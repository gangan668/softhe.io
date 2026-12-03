import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CartProvider } from '../context/CartProvider';
import Store from './Store';

vi.mock('../utils/runtimeConfig', () => ({ commerceEnabled: false }));
vi.mock('../utils/checkout', () => ({ verifyCheckoutSession: vi.fn() }));

describe('Store with commerce disabled', () => {
	it('offers contact paths and does not expose cart-building actions', () => {
		render(
			<MemoryRouter initialEntries={['/store']}>
				<CartProvider><Store /></CartProvider>
			</MemoryRouter>,
		);
		expect(screen.queryByRole('button', { name: /add to cart/i })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /buy now/i })).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: /ask about an order/i })).toHaveAttribute('href', '/contact');
		// Availability is stated once; each product links to a pre-filled question instead.
		expect(screen.getAllByText(/online ordering is unavailable/i)).toHaveLength(1);
		expect(screen.getAllByRole('link', { name: /ask about this option/i }).map((link) => link.getAttribute('href')))
			.toEqual(['/contact?product=windows-11', '/contact?product=windows-10', '/contact?product=bios-optimization']);
	});
});
