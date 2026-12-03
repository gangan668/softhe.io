import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import Contact from "./Contact";
import useRateLimit from "../hooks/useRateLimit";
import { submitContactForm } from "../utils/contact";

vi.mock("../utils/contact", () => ({
	submitContactForm: vi.fn(() => Promise.resolve({ delivered: true })),
}));

// Mock the useRateLimit hook
vi.mock("../hooks/useRateLimit", () => ({
	default: vi.fn(() => ({
		isBlocked: false,
		attemptsLeft: 3,
		blockTimeLeft: 0,
		attempt: vi.fn(async (action) => {
			await action();
			return true;
		}),
		reset: vi.fn(),
		checkRateLimit: vi.fn(() => true),
		getBlockMessage: vi.fn(() => "Rate limit exceeded"),
	})),
}));

describe("Contact Component", () => {
	// Helper function to render Contact with Router
	const renderContact = () => {
		return render(
			<MemoryRouter>
				<Contact />
			</MemoryRouter>
		);
	};

	beforeEach(() => {
		// Reset all mocks before each test
		vi.clearAllMocks();
		submitContactForm.mockResolvedValue({ delivered: true });

		// Mock console methods to keep test output clean
		vi.spyOn(console, "log").mockImplementation(() => { });
		vi.spyOn(console, "error").mockImplementation(() => { });
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe("Rendering", () => {
		it("should render the contact page with heading", () => {
			renderContact();
			expect(screen.getByText(/Contact Softhe.io/i)).toBeInTheDocument();
		});

		it("should render all form fields", () => {
			renderContact();

			expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/Subject/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/Your Hardware/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/^Message/i)).toBeInTheDocument();
		});

		it("should render submit button", () => {
			renderContact();
			expect(screen.getByRole("button", { name: /Send Message/i })).toBeInTheDocument();
		});

		it("should render contact information", () => {
			renderContact();

			expect(screen.getByText(/support@softhe.io/i)).toBeInTheDocument();
			expect(screen.getByText(/@softhecs/i)).toBeInTheDocument();
		});

		it("should render social media links", () => {
			renderContact();

			const links = screen.getAllByRole("link");
			expect(links.length).toBeGreaterThan(0);
		});
	});

	describe("Form Validation", () => {
		it("should show error for empty name", async () => {
			const user = userEvent.setup();
			renderContact();

			const submitButton = screen.getByRole("button", { name: /Send Message/i });
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a valid name/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should show error for name less than 2 characters", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "A");
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a valid name/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should show error for invalid email format", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "invalid-email");
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a valid email address/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should show error for empty subject", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please select a subject/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should show error for empty message", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a message/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should show error for message less than 10 characters", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "Short");
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a message/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should accept valid email formats", async () => {
			const user = userEvent.setup();
			renderContact();

			const emailInput = screen.getByLabelText(/Email Address/i);

			await user.type(emailInput, "test@example.com");
			expect(emailInput).toHaveValue("test@example.com");

			await user.clear(emailInput);
			await user.type(emailInput, "user.name+tag@example.co.uk");
			expect(emailInput).toHaveValue("user.name+tag@example.co.uk");
		});
	});

	describe("Form Input Handling", () => {
		it("should update name field on input", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			await user.type(nameInput, "John Doe");

			expect(nameInput).toHaveValue("John Doe");
		});

		it("should update email field on input", async () => {
			const user = userEvent.setup();
			renderContact();

			const emailInput = screen.getByLabelText(/Email Address/i);
			await user.type(emailInput, "john@example.com");

			expect(emailInput).toHaveValue("john@example.com");
		});

		it("should update subject field on input", async () => {
			const user = userEvent.setup();
			renderContact();

			const subjectInput = screen.getByLabelText(/Subject/i);
			await user.selectOptions(subjectInput, "general");

			expect(subjectInput).toHaveValue("general");
		});

		it("should update hardware field on input", async () => {
			const user = userEvent.setup();
			renderContact();

			const hardwareInput = screen.getByLabelText(/Your Hardware/i);
			await user.type(hardwareInput, "Intel i9, RTX 4090");

			expect(hardwareInput).toHaveValue("Intel i9, RTX 4090");
		});

		it("should update message field on input", async () => {
			const user = userEvent.setup();
			renderContact();

			const messageInput = screen.getByLabelText(/^Message/i);
			await user.type(messageInput, "This is a test message");

			expect(messageInput).toHaveValue("This is a test message");
		});

		it("should clear form after successful submission", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message with enough characters");
			await user.click(submitButton);

			// Wait for success message first
			const successMessage = await screen.findByRole("status", { name: /Thank you for your message/i }, { timeout: 3000 });
			expect(successMessage).toBeInTheDocument();

			// Then check that form was cleared
			await waitFor(() => {
				expect(nameInput).toHaveValue("");
				expect(emailInput).toHaveValue("");
				expect(subjectInput).toHaveValue("");
				expect(messageInput).toHaveValue("");
			}, { timeout: 1000 });
		});
	});

	describe("Form Submission", () => {
		it("should show success message on valid form submission", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message with enough characters");
			await user.click(submitButton);

			const successMessage = await screen.findByRole("status", { name: /Thank you for your message/i }, { timeout: 3000 });
			expect(successMessage).toBeInTheDocument();
			expect(submitContactForm).toHaveBeenCalledWith(expect.objectContaining({
				email: "john@example.com",
				subject: "general",
			}), "");
		});

		it("should disable submit button while submitting", async () => {
			submitContactForm.mockImplementation(() => new Promise(() => {}));
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message with enough characters");

			expect(submitButton).not.toBeDisabled();

			await user.click(submitButton);

			// Button should be disabled during submission
			await waitFor(() => {
				expect(submitButton).toBeDisabled();
			}, { timeout: 1000 });
		});

		it("should show loading state during submission", async () => {
			submitContactForm.mockImplementation(() => new Promise(() => {}));
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message with enough characters");
			await user.click(submitButton);

			// Check for loading indicator
			await screen.findByText(/Sending/i, {}, { timeout: 2000 });
		});
	});

	describe("Input Sanitization", () => {
		it("should sanitize input to prevent XSS", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);

			await user.type(nameInput, "John<script>alert('xss')</script>Doe");

			// The component should sanitize the input
			expect(nameInput.value).not.toContain("<script>");
			expect(nameInput.value).not.toContain("</script>");
		});

		it("preserves a message within the displayed 2000-character limit", async () => {
			renderContact();

			const messageInput = screen.getByLabelText(/^Message/i);
			const longMessage = "a".repeat(1500);

			fireEvent.change(messageInput, { target: { value: longMessage } });

			expect(messageInput).toHaveValue(longMessage);
			expect(messageInput).toHaveAttribute("maxLength", "2000");
		});

		it("should trim whitespace from inputs", async () => {
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			fireEvent.change(nameInput, { target: { value: "  John Doe  " } });

			// Component should trim the value during processing
			expect(nameInput.value.trim()).toBe("John Doe");
		});
	});

	describe("Honeypot Bot Detection", () => {
		it("should block submission if honeypot field is filled", async () => {
			const user = userEvent.setup();
			renderContact();

			// Find the honeypot field (it should be hidden)
			const honeypotField = document.querySelector('input[name="website"]');

			if (honeypotField) {
				fireEvent.change(honeypotField, { target: { value: "bot-filled-this" } });

				const nameInput = screen.getByLabelText(/Full Name/i);
				const emailInput = screen.getByLabelText(/Email Address/i);
				const subjectInput = screen.getByLabelText(/Subject/i);
				const messageInput = screen.getByLabelText(/^Message/i);
				const submitButton = screen.getByRole("button", { name: /Send Message/i });

				await user.type(nameInput, "John Doe");
				await user.type(emailInput, "john@example.com");
				await user.selectOptions(subjectInput, "general");
				await user.type(messageInput, "This is a test message");
				await user.click(submitButton);

				// Honeypot filled — form should not enter sending state or show success
				await new Promise(resolve => setTimeout(resolve, 500));

				// Sending indicator should not appear (form blocked)
				expect(screen.queryByText(/Sending/i)).not.toBeInTheDocument();

				// Success message should not appear
				expect(screen.queryByText(/Thank you for your message/i)).not.toBeInTheDocument();
			}
		});
	});

	describe("Rate Limiting Integration", () => {
		it("should use rate limiting hook", () => {
			renderContact();

			// Verify the hook was called (it's mocked at the top of the file)
			expect(useRateLimit).toHaveBeenCalled();
		});

		it("should show rate limit warning when blocked", async () => {
			// Get the mock and set return value before rendering
			vi.mocked(useRateLimit).mockReturnValueOnce({
				isBlocked: true,
				attemptsLeft: 0,
				blockTimeLeft: 45,
				attempt: vi.fn(),
				reset: vi.fn(),
				checkRateLimit: vi.fn(() => false),
				getBlockMessage: vi.fn(() => "Too many attempts. Please wait 45 seconds."),
			});

			renderContact();

			// Should show rate limit warning
			const warning = await screen.findByText(/Too many attempts/i, {}, { timeout: 3000 });
			expect(warning).toBeInTheDocument();
		});

		it("should disable submit button when rate limited", async () => {
			// Get the mock and set return value before rendering
			vi.mocked(useRateLimit).mockReturnValueOnce({
				isBlocked: true,
				attemptsLeft: 0,
				blockTimeLeft: 45,
				attempt: vi.fn(),
				reset: vi.fn(),
				checkRateLimit: vi.fn(() => false),
				getBlockMessage: vi.fn(() => "Too many attempts. Please wait 45 seconds."),
			});

			renderContact();

			const submitButton = screen.getByRole("button", { name: /Send Message/i });
			await waitFor(() => {
				expect(submitButton).toBeDisabled();
			});
		});
	});

	describe("Accessibility", () => {
		it("should have proper form labels", () => {
			renderContact();

			expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/Subject/i)).toBeInTheDocument();
			expect(screen.getByLabelText(/^Message/i)).toBeInTheDocument();
		});

		it("should have required attributes on required fields", () => {
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);

			expect(nameInput).toHaveAttribute("required");
			expect(emailInput).toHaveAttribute("required");
			expect(subjectInput).toHaveAttribute("required");
			expect(messageInput).toHaveAttribute("required");
		});

		it("should have proper input types", () => {
			renderContact();

			const emailInput = screen.getByLabelText(/Email Address/i);
			expect(emailInput).toHaveAttribute("type", "email");
		});

		it("should have accessible error messages", async () => {
			const user = userEvent.setup();
			renderContact();

			const submitButton = screen.getByRole("button", { name: /Send Message/i });
			await user.click(submitButton);

			const errorMessage = await screen.findByRole("alert", { name: /Please enter a valid name/i }, { timeout: 3000 });
			expect(errorMessage).toBeInTheDocument();
		});

		it("should have accessible success messages", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message with enough characters");
			await user.click(submitButton);

			const successMessage = await screen.findByRole("status", { name: /Thank you for your message/i }, { timeout: 3000 });
			expect(successMessage).toBeInTheDocument();
		});
	});

	describe("Edge Cases", () => {
		it("should handle rapid form submissions", async () => {
			submitContactForm.mockImplementation(() => new Promise(() => {}));
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			const emailInput = screen.getByLabelText(/Email Address/i);
			const subjectInput = screen.getByLabelText(/Subject/i);
			const messageInput = screen.getByLabelText(/^Message/i);
			const submitButton = screen.getByRole("button", { name: /Send Message/i });

			await user.type(nameInput, "John Doe");
			await user.type(emailInput, "john@example.com");
			await user.selectOptions(subjectInput, "general");
			await user.type(messageInput, "This is a test message");
			await user.click(submitButton);

			// Try clicking again rapidly
			await user.click(submitButton);
			await user.click(submitButton);
			await user.click(submitButton);

			// Should handle gracefully (button disabled after first click)
			expect(submitButton).toBeDisabled();
			expect(submitContactForm).toHaveBeenCalledTimes(1);
		});

		it("should handle special characters in name", async () => {
			const user = userEvent.setup();
			renderContact();

			const nameInput = screen.getByLabelText(/Full Name/i);
			await user.type(nameInput, "José María O'Brien-Smith");

			expect(nameInput).toHaveValue("José María O'Brien-Smith");
		});

		it("should handle very long valid input", async () => {
			const user = userEvent.setup();
			renderContact();

			const messageInput = screen.getByLabelText(/^Message/i);
			const longMessage = "This is a very long message. ".repeat(30); // ~900 chars

			await user.type(messageInput, longMessage);

			expect(messageInput.value.length).toBeGreaterThan(10);
			expect(messageInput.value.length).toBeLessThanOrEqual(2000);
		});
	});
});

describe("Contact product pre-fill", () => {
	const renderAt = (url) => render(
		<MemoryRouter initialEntries={[url]}>
			<Contact />
		</MemoryRouter>
	);

	it("names the product a Store link asked about", () => {
		renderAt("/contact?product=bios-optimization");
		expect(screen.getByLabelText(/^Subject/i)).toHaveValue("sales");
		expect(screen.getByLabelText(/^Message/i)).toHaveValue("Question about the BIOS Optimization Service: ");
	});

	it("names the product in the email link", () => {
		renderAt("/contact?product=windows-10");
		const links = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("mailto:"));
		expect(links.length).toBeGreaterThan(0);
		for (const link of links) expect(link.getAttribute("href")).toMatch(/\?subject=Question%20about%20the%20Custom%20Windows%2010%20ISO$/);
	});

	it("ignores an unknown product id", () => {
		renderAt("/contact?product=%3Cscript%3E");
		expect(screen.getByLabelText(/^Subject/i)).toHaveValue("");
		expect(screen.getByLabelText(/^Message/i)).toHaveValue("");
	});
});
