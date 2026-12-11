import nodemailer from "nodemailer";
import dotenv from "dotenv";

import {
  bookingNotificationTemplate,
  customerContactTemplate,
  closureTemplate,
  otpTemplate,
} from "../services/mailTemplates.js";

dotenv.config();

// SMTP configuration
const emailUser = process.env.EMAIL_USER?.trim();
const emailPassword = process.env.EMAIL_APP_PASSWORD?.replace(/\s+/g, "");
const emailHost = process.env.EMAIL_HOST?.trim();
const emailPort = Number(process.env.EMAIL_PORT || 465);

const configured = Boolean(
  emailHost &&
    emailUser &&
    emailPassword &&
    !emailUser.includes("your-gmail") &&
    !emailPassword.includes("your-16-character") &&
    Number.isInteger(emailPort) &&
    emailPort > 0
);

// SMTP transport
const transport = configured
  ? nodemailer.createTransport({
      host: emailHost,
      port: emailPort,
      secure:
        String(process.env.EMAIL_SECURE || emailPort === 465) === "true",
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
      auth: {
        user: emailUser,
        pass: emailPassword,
      },
    })
  : null;

export const emailConfigured = configured;

// Verify SMTP connection
export async function verifyEmailTransport() {
  if (!transport) {
    throw new Error("Email service is not configured. Check your .env file.");
  }

  try {
    await transport.verify();
    console.log("[EMAIL] SMTP connection verified successfully.");
    return true;
  } catch (error) {
    console.error("[EMAIL SMTP ERROR]", error.message);
    throw error;
  }
}

// Common email delivery function
export async function deliverMail({ to, subject, text, html }) {
  if (!transport) {
    return false;
  }

  if (!to) {
    throw new Error("Recipient email address is missing.");
  }

  try {
    const info = await transport.sendMail({
      from: process.env.EMAIL_FROM || emailUser,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
    });

    if (!info.accepted || info.accepted.length === 0) {
      throw new Error("SMTP did not accept the recipient email.");
    }

    console.log("[EMAIL SENT]", {
      to,
      messageId: info.messageId,
      accepted: info.accepted,
    });

    return true;
  } catch (error) {
    console.error("[EMAIL SEND FAILED]", {
      message: error.message,
      code: error.code,
      responseCode: error.responseCode,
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