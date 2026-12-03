import BenchmarkEvidenceLink from '../components/BenchmarkEvidenceLink';
import { benchmarkResults } from '../data/benchmark';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { absoluteUrl } from '../config/site';
import { useCart } from '../context/useCart';
import SEO from '../components/SEO';
import { trackEvent } from '../utils/analytics';
import { PRODUCTS as products } from '../data/products';
import { verifyCheckoutSession } from '../utils/checkout';
import { commerceEnabled } from '../utils/runtimeConfig';
import './Store.css';

function Store() {
	const { addToCart, clearCart } = useCart();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const checkoutQuery = searchParams.get('checkout');
	const checkoutSessionId = searchParams.get('session_id');
	const [addedToCart, setAddedToCart] = useState(null);
	const addedTimerRef = useRef(null);
	// No preselection: a recommendation appears only after the visitor picks a statement.
	const [quizChoice, setQuizChoice] = useState(null);
	const [checkoutStatus, setCheckoutStatus] = useState(null);
	const checkoutDisplayStatus = checkoutStatus ?? (
		checkoutQuery === 'success'
			? checkoutSessionId
				? { type: 'pending', message: 'Verifying your payment with Stripe…' }
				: { type: 'error', message: 'We could not verify this checkout. Your cart has been kept.' }
			: null
	);

	useEffect(() => {
		let timer;
		const scrollToProduct = () => {
			let productId;
			try {
				productId = decodeURIComponent(window.location.hash.slice(1));
			} catch {
				return;
			}
			if (!products.some((product) => product.id === productId)) return;
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				const card = document.getElementById(productId);
				if (card) window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 90, behavior: 'instant' });
			}, 0);
		};
		scrollToProduct();
		window.addEventListener('hashchange', scrollToProduct);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener('hashchange', scrollToProduct);
		};
	}, []);

	useEffect(() => () => window.clearTimeout(addedTimerRef.current), []);

	useEffect(() => {
		trackEvent('view_item_list', {
			item_list_name: 'store_products',
			items: products.map((product) => ({
				item_id: product.id,
				item_name: product.name,
				price: product.price,
				currency: 'EUR',
			})),
		});
	}, []);

	useEffect(() => {
		if (checkoutQuery !== 'success') return undefined;
		const sessionId = checkoutSessionId;
		if (!sessionId) return undefined;

		let active = true;
		verifyCheckoutSession(sessionId)
			.then((session) => {
				if (!active) return;
				if (session.paid && session.status === 'complete') {
					clearCart();
					setCheckoutStatus({
						type: 'success',
						message: 'Payment confirmed. Your order is being prepared and a confirmation will be sent to you.',
					});
					trackEvent('purchase', {
						transaction_id: session.id,
						value: typeof session.amountTotal === 'number' ? session.amountTotal / 100 : undefined,
						currency: session.currency?.toUpperCase() || 'EUR',
						items: session.items?.map((item) => ({ item_id: item.id, quantity: item.quantity })),
					});
				} else {
					setCheckoutStatus({
						type: 'pending',
						message: 'Your payment is still processing. Your cart has been kept; refresh this page to check again.',
					});
				}
			})
			.catch((error) => {
				if (active) setCheckoutStatus({ type: 'error', message: `${error.message} Your cart has been kept.` });
			});
		return () => { active = false; };
	}, [checkoutQuery, checkoutSessionId, clearCart]);

	const handleAddToCart = (product) => {
		addToCart(product);
		trackEvent('add_to_cart', {
			item_id: product.id,
			item_name: product.name,
			value: product.price,
			currency: 'EUR',
		});
		setAddedToCart(product.id);
		window.clearTimeout(addedTimerRef.current);
		addedTimerRef.current = window.setTimeout(() => setAddedToCart(null), 2000);
	};

	const handleBuyNow = (product) => {
		if (!commerceEnabled) return;
		addToCart(product);
		trackEvent('begin_checkout', {
			item_id: product.id,
			item_name: product.name,
			value: product.price,
			currency: 'EUR',
		});
		navigate('/checkout');
	};

	const handleQuizChoice = (productId, reason) => {
		setQuizChoice(productId);
		trackEvent('product_recommendation_select', {
			item_id: productId,
			reason,
		});
	};

	const recommendedProduct = products.find((product) => product.id === quizChoice) || null;

	return (
		<>
			<SEO
				structuredData={{
					"@context": "https://schema.org",
					"@type": "ItemList",
					name: "Softhe.io PC Optimization Products",
					itemListElement: products.map((product, index) => ({
						"@type": "ListItem",
						position: index + 1,
						item: {
							"@type": "Product",
							name: product.name,
							description: product.description,
							...(commerceEnabled ? { offers: {
								"@type": "Offer",
								price: product.price,
								priceCurrency: "EUR",
								availability: "https://schema.org/InStock",
								url: `${absoluteUrl('/store')}#${product.id}`,
							} } : {}),
						},
					})),
				}}
			/>
			<div className="store-page">
				{!commerceEnabled && (
					<div className="checkout-result checkout-result-pending" role="status">
						<div className="container">
							<i className="fas fa-info-circle" aria-hidden="true"></i>
							<strong>Online ordering is unavailable</strong>
							<span>You can review products and prices here. Contact us with your hardware details if you have questions.</span>
							<Link to="/contact" className="status-contact-link">Ask about an order</Link>
						</div>
					</div>
				)}
				{checkoutDisplayStatus && (
					<div className={`checkout-result checkout-result-${checkoutDisplayStatus.type}`} role={checkoutDisplayStatus.type === 'error' ? 'alert' : 'status'}>
						<div className="container">
							<strong>{checkoutDisplayStatus.type === 'success' ? 'Order confirmed' : checkoutDisplayStatus.type === 'error' ? 'Verification needed' : 'Checking your order'}</strong>
							<span>{checkoutDisplayStatus.message}</span>
						</div>
					</div>
				)}
				<section className="store">
					<div className="container">
						<div className="store-intro">
							<div>
								<span className="section-kicker">Store</span>
								<h1>Choose Windows, BIOS tuning, or both.</h1>
								<p>
									Choose a Windows build for operating-system changes or BIOS tuning for firmware
								and memory settings.{commerceEnabled ? ' The server checks the order before Stripe opens.' : ''}
								</p>
							</div>
							<div className="store-trust">
								{commerceEnabled && <div>
									<strong>Stripe</strong>
									<span>Secure hosted checkout</span>
								</div>}
								<div>
									<strong>Withdrawal</strong>
									<span>Online request available</span>
								</div>
								<div>
									<strong>Support</strong>
									<span>Email and Discord</span>
								</div>
							</div>
						</div>

						<p className="visually-hidden" role="status">
							{addedToCart ? `${products.find((product) => product.id === addedToCart)?.name} added to cart.` : ''}
						</p>

						{/* On phones the full cards stack, so this list lets visitors jump straight to one. */}
						<nav className="product-jump" aria-label="Products on this page">
							{products.map((product) => (
								<a key={product.id} href={`#${product.id}`}>
									<span className="product-jump-name">{product.name}</span>
									<span className="product-jump-price">€{product.price}</span>
									<span className="product-jump-fit">{product.badge}</span>
								</a>
							))}
						</nav>

						<div className="products-grid">
							{products.map((product) => (
								<div key={product.id} id={product.id} className="product-card">
									{product.badge && (
										<div className="product-badge">{product.badge}</div>
									)}
									<div className="product-image">
										<i className={product.icon} aria-hidden="true"></i>
									</div>
									<div className="product-info">
										<div className="product-heading">
											<h2>{product.name}</h2>
											<div className="product-price">
												<span className="price">€{product.price}</span>
											</div>
										</div>
										<p>{product.description}</p>
										<div className="best-for">
											<span>Best for</span>
											<strong>{product.bestFor}</strong>
										</div>
										<ul className="product-features">
											{product.features.map((feature, index) => (
												<li key={index}>{feature}</li>
											))}
										</ul>
										<div className="product-actions">
											{commerceEnabled ? (
												<>
											<button
												onClick={() => handleAddToCart(product)}
												className={`btn ${addedToCart === product.id ? 'btn-success' : 'btn-secondary'}`}
											>
												{addedToCart === product.id ? (
													<>
														<i className="fas fa-check" aria-hidden="true"></i>
														Added to Cart
													</>
												) : (
													<>
														<i className="fas fa-cart-plus" aria-hidden="true"></i>
														Add to Cart
													</>
												)}
											</button>
											<button
												onClick={() => handleBuyNow(product)}
												className="btn btn-primary"
											>
												<i className="fas fa-bolt" aria-hidden="true"></i>
												Buy Now
											</button>
												</>
											) : (
												<Link
													to={`/contact?product=${encodeURIComponent(product.id)}`}
													className="btn btn-secondary product-ask"
												>
													<i className="fas fa-envelope" aria-hidden="true"></i>
													Ask about this option
												</Link>
											)}
										</div>
									</div>
								</div>
							))}
						</div>

						<div className="product-finder">
							<div>
								<span className="section-kicker">Quick fit</span>
							<h2>Find the closest match for your PC</h2>
							<p>Choose the statement that matches your requirement. Contact support if none of them fit.</p>
							</div>
							<div className="finder-controls" role="group" aria-label="Product recommendation options">
								<button
									type="button"
									className={quizChoice === 'windows-11' ? 'active' : ''}
									aria-pressed={quizChoice === 'windows-11'}
									onClick={() => handleQuizChoice('windows-11', 'newer_pc_windows_11')}
								>
									My PC requires Windows 11
								</button>
								<button
									type="button"
									className={quizChoice === 'windows-10' ? 'active' : ''}
									aria-pressed={quizChoice === 'windows-10'}
									onClick={() => handleQuizChoice('windows-10', 'competitive_windows_baseline')}
								>
									I want a streamlined Windows 10 build
								</button>
								<button
									type="button"
									className={quizChoice === 'bios-optimization' ? 'active' : ''}
									aria-pressed={quizChoice === 'bios-optimization'}
									onClick={() => handleQuizChoice('bios-optimization', 'untuned_hardware')}
								>
									I need my BIOS and memory settings checked
								</button>
							</div>
							<div className="finder-result" aria-live="polite">
								{recommendedProduct ? (
									<>
										<span>Recommended</span>
										<strong>{recommendedProduct.name}</strong>
										<p>{recommendedProduct.bestFor}</p>
										<a href={`#${recommendedProduct.id}`} className="finder-link">See details and price</a>
									</>
								) : (
									<p>Pick the statement that fits your PC to see which option we suggest.</p>
								)}
							</div>
						</div>

						<div className="store-assurance" aria-label="Store purchase confidence">
							<div className="assurance-item">
								<i className="fas fa-lock" aria-hidden="true"></i>
								<div>
									<strong>{commerceEnabled ? 'Server-validated checkout' : 'Ordering is paused'}</strong>
									<span>{commerceEnabled ? 'Product prices and quantities are verified before Stripe opens.' : 'You can compare options and prices now, and ask us about any of them.'}</span>
								</div>
							</div>
							<div className="assurance-item">
								<i className="fas fa-tags" aria-hidden="true"></i>
								<div>
									<strong>Bundle discounts</strong>
									<span>Two different products save 5%; all three save 10% at checkout.</span>
								</div>
							</div>
							<div className="assurance-item">
								<i className="fas fa-circle-question" aria-hidden="true"></i>
								<div>
									<strong>Ask before ordering</strong>
									<span>Ask support before buying if hardware fit is unclear.</span>
								</div>
							</div>
						</div>

						<div className="store-proof" aria-label="Benchmark evidence">
							<div>
								<span className="section-kicker">Benchmark context</span>
								<h2>See the limits of the preliminary CS2 comparison.</h2>
								<p>
									One PC measured {benchmarkResults.averageFps.stock} and {benchmarkResults.averageFps.optimized} average FPS across two configurations. Windows edition,
									memory settings, and GPU driver changed. <BenchmarkEvidenceLink />
								</p>
							</div>
							<Link to="/performance" className="proof-link">
								Read the benchmark details
								<i className="fas fa-arrow-right" aria-hidden="true"></i>
							</Link>
						</div>

						<div className="store-note">
							<div>
								<i className="fas fa-circle-info" aria-hidden="true"></i>
								<span>Not sure which option fits your hardware?</span>
							</div>
							<Link to="/contact">Ask before buying</Link>
						</div>
					</div>
				</section>
			</div>
		</>
	);
}

export default Store;
