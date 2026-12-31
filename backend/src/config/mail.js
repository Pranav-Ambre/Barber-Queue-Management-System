import dotenv from "dotenv";

import {
  bookingNotificationTemplate,
  customerContactTemplate,
  closureTemplate,
  otpTemplate,
} from "../services/mailTemplates.js";

dotenv.config();

const BREVO_API_URL = "https://api.brevo.com/v3";

const apiKey = process.env.BREVO_API_KEY?.trim();
const senderName = process.env.EMAIL_FROM_NAME?.trim();
const senderEmail = process.env.EMAIL_FROM_EMAIL?.trim();

const configured = Boolean(
  apiKey &&
  senderName &&
  senderEmail &&
  !apiKey.includes("your_brevo_api_key") &&
  senderEmail.includes("@"),
);

export const emailConfigured = configured;

// Verify Brevo API credentials
export async function verifyEmailTransport() {
  if (!configured) {
    throw new Error(
      "Email service is not configured. Check your Brevo environment variables.",
    );
  }

  try {
    const response = await fetch(`${BREVO_API_URL}/account`, {
      method: "GET",
      headers: {
        "api-key": apiKey,
        accept: "application/json",
      },
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Brevo verification failed (${response.status}): ${errorBody}`,
      );
    }

    console.log("[EMAIL] Brevo API connection verified successfully.");
    return true;
  } catch (error) {
    console.error("[BREVO VERIFICATION ERROR]", error.message);
    throw error;
  }
}

// Common email delivery function
export async function deliverMail({ to, subject, text, html }) {
  if (!configured) {
    return false;
  }

  if (!to) {
    throw new Error("Recipient email address is missing.");
  }

  try {
    const recipients = Array.isArray(to) ? to : [to];

    const payload = {
      sender: {
        name: senderName,
        email: senderEmail,
      },
      to: recipients.map((email) => ({ email })),
      subject,
      ...(text ? { textContent: text } : {}),
      ...(html ? { htmlContent: html } : {}),
    };

    const response = await fetch(`${BREVO_API_URL}/smtp/email`, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.message ||
          `Brevo email request failed with status ${response.status}`,
      );
    }

    console.log("[EMAIL SENT]", {
      to: recipients,
      messageId: result.messageId,
    });

    return true;
  } catch (error) {
    console.error("[EMAIL SEND FAILED]", {
      message: error.message,
    });

    throw error;
  }
}

// OTP verification email
export async function sendOtpEmail(to, otp) {
  return deliverMail({
    to,
    ...otpTemplate(otp),
  });
}

// Customer contact notification
export async function sendCustomerContactEmail(to, data) {
  return deliverMail({
    to,
    ...customerContactTemplate(data),
  });
}

// Booking confirmation email
export async function sendBookingNotificationEmail(to, data) {
  return deliverMail({
    to,
    ...bookingNotificationTemplate(data),
  });
}

// Emergency closure notification
export async function sendEmergencyClosureEmail(to, data) {
  return deliverMail({
    to,
    ...closureTemplate({
      kind: "emergency",
      ...data,
    }),
  });
}
