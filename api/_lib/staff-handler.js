const { adminRequest, verifyStaff } = require('./supabase');
const { clientIp, enforceRateLimit, enforceSameOrigin, jsonOnly, sendPublicError } = require('./portal-security');
const { claimKey, deleteKey, redisCommand, setKey } = require('./redis');
const { sendTicketEmail, ticketEmailConfigured } = require('./ticket-email');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['open', 'in_progress', 'waiting_for_customer', 'closed']);
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const QUEUE_PAGE_SIZE = 25;
const MESSAGE_PAGE_SIZE = 100;
const LIST_PAGE_SIZE = 50;

// The pattern checks shape only; this also rejects impossible dates such as
// 2026-02-30 or 25:61, which PostgREST would otherwise turn into a 500.
const isRealTimestamp = (value) => {
	if (!ISO_TIMESTAMP.test(value)) return false;
	const [year, month, day, hour, minute, second] = value.match(/\d+/g).slice(0, 6).map(Number);
	const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
		&& date.getUTCHours() === hour && date.getUTCMinutes() === minute && date.getUTCSeconds() === second;
};

// Keyset cursor: the sort timestamp and id of the last row already shown. Unlike an
// offset, it does not skip or repeat rows when rows change between page reads.
const readCursor = (query) => {
	const at = query?.beforeAt; const id = query?.beforeId;
	if (at === undefined && id === undefined) return { cursor: null };
	if (!isRealTimestamp(String(at)) || !UUID.test(String(id))) return { invalid: true };
	return { cursor: { at: String(at), id: String(id).toLowerCase() } };
};
const beforeFilter = (column, cursor) => (cursor
	? `&or=${encodeURIComponent(`(${column}.lt."${cursor.at}",and(${column}.eq."${cursor.at}",id.lt.${cursor.id}))`)}`
	: '');
// Reads one page newest first, ordered by (column, id) so equal timestamps keep a stable order.
const keysetPage = async (table, filter, select, column, cursor, size) => {
	const rows = (await adminRequest(`${table}?${filter}select=${select}${beforeFilter(column, cursor)}&order=${column}.desc,id.desc&limit=${size + 1}`)) || [];
	const page = rows.slice(0, size);
	const last = page[page.length - 1];
	return { rows: page, nextCursor: rows.length > size && last ? { beforeAt: last[column], beforeId: last.id } : null };
};
const audit = (actor, eventType, resourceType, resourceId, metadata = {}) => adminRequest('staff_audit_events', {
	method: 'POST', body: { actor_id: actor.id, event_type: eventType, resource_type: resourceType, resource_id: resourceId || null, metadata },
});

// The reply is already stored, so delivery problems are logged instead of failing it.
const notifyCustomer = async (ticketId, message) => {
	if (!message?.id || !ticketEmailConfigured()) return false;
	try {
		const ticket = (await adminRequest(`tickets?id=eq.${ticketId}&select=id,user_id,subject,status`))?.[0];
		const owner = ticket && (await adminRequest(`profiles?id=eq.${ticket.user_id}&select=email,full_name`))?.[0];
		if (!owner?.email) return false;
		await sendTicketEmail({ recipient: owner.email, customerName: owner.full_name || owner.email, ticket, message });
		return true;
	} catch (error) {
		console.error('ticket_delivery_failed', { message: error instanceof Error ? error.message : 'Unknown ticket notification error' });
		return false;
	}
};

async function staffApi(req, res) {
	res.setHeader('Cache-Control', 'no-store, private');
	res.setHeader('Vary', 'Authorization');
	let activeLock = null;
	try {
		const action = String(req.query?.action || 'status');
		const adminOnly = ['orders', 'customers', 'grant', 'revoke'].includes(action);
		const actor = await verifyStaff(req, { adminOnly });
		await Promise.all([
			enforceRateLimit('staff:user', actor.id, 120, 60),
			enforceRateLimit('staff:ip', clientIp(req), 180, 60),
		]);

		if (req.method === 'GET' && action === 'status') {
			const sessions = await adminRequest('rpc/staff_session_summary', { method: 'POST', body: { target_user: actor.id } });
			return res.status(200).json({ authorized: true, role: actor.staffRole, expiresAt: actor.staffExpiresAt, mfa: 'aal2', sessions: sessions || [] });
		}
		if (req.method === 'GET' && ['queue', 'ticket', 'orders', 'customers'].includes(action)) {
			const { cursor, invalid } = readCursor(req.query);
			if (invalid) return res.status(400).json({ error: 'Invalid request' });
			if (action === 'queue') {
				const { rows: tickets, nextCursor } = await keysetPage('tickets', '', 'id,user_id,subject,category,status,created_at,updated_at', 'updated_at', cursor, QUEUE_PAGE_SIZE);
				const ids = [...new Set(tickets.map((t) => t.user_id))].filter((id) => UUID.test(id));
				const profiles = ids.length ? await adminRequest(`profiles?id=in.(${ids.join(',')})&select=id,email,full_name`) : [];
				const owners = Object.fromEntries((profiles || []).map((p) => [p.id, { email: p.email, fullName: p.full_name }]));
				await audit(actor, 'staff.ticket_queue_read', 'ticket', null, { returned: tickets.length, continued: Boolean(cursor) });
				return res.status(200).json({ tickets: tickets.map((t) => ({ ...t, owner: owners[t.user_id] || null })), nextCursor });
			}
			if (action === 'ticket') {
				const id = String(req.query?.id || ''); if (!UUID.test(id)) return res.status(404).json({ error: 'Not found' });
				const ticket = (await adminRequest(`tickets?id=eq.${id}&select=id,user_id,subject,category,status,created_at,updated_at`))?.[0];
				if (!ticket) return res.status(404).json({ error: 'Not found' });
				// Read the newest page first so a long thread never hides the latest customer
				// reply. The page is returned oldest to newest, with a cursor to earlier messages.
				const { rows, nextCursor } = await keysetPage('ticket_messages', `ticket_id=eq.${id}&`, 'id,author_id,body,created_at', 'created_at', cursor, MESSAGE_PAGE_SIZE);
				await audit(actor, 'staff.ticket_read', 'ticket', id, cursor ? { continued: true } : {});
				return res.status(200).json({ ticket, messages: rows.reverse(), nextCursor });
			}
			if (action === 'orders') {
				const { rows: orders, nextCursor } = await keysetPage('orders', '', 'id,customer_email,status,amount_total,currency,created_at', 'created_at', cursor, LIST_PAGE_SIZE);
				await audit(actor, 'staff.orders_read', 'order', null, { returned: orders.length, continued: Boolean(cursor) });
				return res.status(200).json({ orders, nextCursor });
			}
			const { rows: customers, nextCursor } = await keysetPage('profiles', '', 'id,email,full_name,account_status,created_at', 'created_at', cursor, LIST_PAGE_SIZE);
			await audit(actor, 'staff.customers_read', 'profile', null, { returned: customers.length, continued: Boolean(cursor) });
			return res.status(200).json({ customers, nextCursor });
		}
		if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
		jsonOnly(req); enforceSameOrigin(req);
		const idempotencyKey = String(req.headers?.['idempotency-key'] || '').trim();
		if (!/^[A-Za-z0-9_-]{20,100}$/.test(idempotencyKey)) return res.status(400).json({ error: 'A valid idempotency key is required' });
		const replayKey = `portal:staff-write:${actor.id}:${idempotencyKey}`;
		const cached = await redisCommand(['GET', replayKey]);
		if (cached) {
			const replay = JSON.parse(cached);
			return res.status(200).json({ ...replay, duplicate: true });
		}
		activeLock = `${replayKey}:lock`;
		if (!(await claimKey(activeLock, '1', 60))) return res.status(409).json({ error: 'Request already in progress' });
		const complete = async (status, payload) => {
			await setKey(replayKey, JSON.stringify(payload), 24 * 3600);
			activeLock = null;
			return res.status(status).json(payload);
		};
		const fail = async (status, payload) => {
			await deleteKey(activeLock).catch(() => {});
			activeLock = null;
			return res.status(status).json(payload);
		};
		if (action === 'reply') {
			const ticketId = String(req.body?.ticketId || ''); const body = String(req.body?.message || '').trim();
			if (!UUID.test(ticketId) || body.length < 1 || body.length > 4000) return fail(400, { error: 'Invalid request' });
			const ticket = (await adminRequest(`tickets?id=eq.${ticketId}&select=id,status`))?.[0];
			if (!ticket || ticket.status === 'closed') return fail(404, { error: 'Not found' });
			const message = await adminRequest('ticket_messages', { method: 'POST', body: { ticket_id: ticketId, author_id: actor.id, body }, headers: { Prefer: 'return=representation' } });
			await adminRequest(`tickets?id=eq.${ticketId}`, { method: 'PATCH', body: { status: 'waiting_for_customer', updated_at: new Date().toISOString() } });
			await audit(actor, 'staff.ticket_replied', 'ticket', ticketId, { messageId: message?.[0]?.id });
			// Record the saved reply before emailing, so a retry after a slow or
			// interrupted delivery replays this result instead of posting it twice.
			const saved = { id: message?.[0]?.id };
			await setKey(replayKey, JSON.stringify(saved), 24 * 3600);
			activeLock = null;
			const notified = await notifyCustomer(ticketId, message?.[0]);
			return res.status(201).json({ ...saved, notified });
		}
		if (action === 'status') {
			const ticketId = String(req.body?.ticketId || ''); const status = String(req.body?.status || '');
			if (!UUID.test(ticketId) || !STATUSES.has(status)) return fail(400, { error: 'Invalid request' });
			const updated = await adminRequest(`tickets?id=eq.${ticketId}`, { method: 'PATCH', body: { status, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=representation' } });
			if (!updated?.length) return fail(404, { error: 'Not found' });
			await audit(actor, 'staff.ticket_status_changed', 'ticket', ticketId, { status });
			return complete(200, { updated: true });
		}
		if (action === 'grant') {
			const targetUser = String(req.body?.targetUser || ''); const role = String(req.body?.role || ''); const reason = String(req.body?.reason || '').trim(); const expiresAt = String(req.body?.expiresAt || '');
			if (!UUID.test(targetUser) || !['staff','admin'].includes(role) || reason.length < 3 || !Number.isFinite(Date.parse(expiresAt))) return fail(400, { error: 'Invalid request' });
			await adminRequest('rpc/grant_staff_access', { method: 'POST', body: { target_user: targetUser, actor_user: actor.id, target_role: role, valid_until: expiresAt, reason } });
			return complete(200, { granted: true });
		}
		if (action === 'revoke') {
			const targetUser = String(req.body?.targetUser || ''); const reason = String(req.body?.reason || '').trim();
			if (!UUID.test(targetUser) || targetUser === actor.id || reason.length < 3) return fail(400, { error: 'Invalid request' });
			await adminRequest('rpc/revoke_staff_access', { method: 'POST', body: { target_user: targetUser, revoker: actor.id, revoke_reason: reason } });
			return complete(200, { revoked: true });
		}
		return fail(404, { error: 'Not found' });
	} catch (error) {
		if (activeLock) await deleteKey(activeLock).catch(() => {});
		return sendPublicError(res, error, 'Request could not be completed');
	}
}

module.exports = staffApi;
