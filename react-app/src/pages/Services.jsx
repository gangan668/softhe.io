import { Link } from 'react-router-dom';
import { PRODUCTS } from '../data/products';
import './Services.css';

const processSteps = [
	{
		title: 'Profile',
		text: 'Send your hardware, operating system, main games, and the problem you want to fix.',
	},
	{
		title: 'Tune',
		text: 'We apply Windows, BIOS, and software changes that match the system.',
	},
	{
		title: 'Validate',
		text: 'We check stability, resource use, and repeatable benchmark results.',
	},
	{
		title: 'Support',
		text: 'Get help with installation, compatibility, and later configuration questions.',
	},
];

function Services() {
	return (
		<>
			<div className="services-page">
				<section className="services-detailed">
					<div className="container">
						<div className="services-intro">
							<div>
								<span className="section-kicker">How the service works</span>
								<h1>What happens to your PC.</h1>
							</div>
							<p>
								Every service follows the same four steps, from your hardware details to support
								after the work is done. Prices and the full product comparison are in the store.
							</p>
						</div>

						<ol className="process-steps">
							{processSteps.map((step, index) => (
								<li className="process-step" key={step.title}>
									<div className="step-number" aria-hidden="true">{index + 1}</div>
									<h2>{step.title}</h2>
									<p>{step.text}</p>
								</li>
							))}
						</ol>
					</div>
				</section>

				<section className="process" aria-labelledby="services-options-title">
					<div className="container">
						<div className="process-header">
							<span className="section-kicker">Services</span>
							<h2 id="services-options-title" className="section-title">Where the work is applied</h2>
						</div>
						<div className="services-grid">
							{PRODUCTS.map((service) => (
								<article className="service-card" key={service.id}>
									<div className="service-visual">
										<i className={service.icon} aria-hidden="true"></i>
									</div>
									<div className="service-body">
										<h3>{service.name}</h3>
										<p>{service.description}</p>
										<div className="service-fit">
											<span>Best for</span>
											<strong>{service.bestFor}</strong>
										</div>
										<Link to={`/store#${service.id}`} className="btn btn-secondary service-action">
											Price and details <i className="fas fa-arrow-right" aria-hidden="true"></i>
										</Link>
									</div>
								</article>
							))}
						</div>
						<div className="services-cta">
							<div>
								<h3>Need help choosing?</h3>
								<p>Send your CPU, GPU, memory, motherboard, and main games before buying.</p>
							</div>
							<div className="services-cta-actions">
								<Link to="/contact" className="btn btn-primary">Check compatibility</Link>
								<Link to="/store" className="btn btn-secondary">Compare products</Link>
							</div>
						</div>
					</div>
				</section>
			</div>
		</>
	);
}

export default Services;
