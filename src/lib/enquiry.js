import { mailHref, whatsappHref } from "./contact.js";
import { SITE } from "../data/site.js";

// Backend-ready enquiry submission.
// - If VITE_ENQUIRY_ENDPOINT is set (a Formspree / Getform / custom endpoint
//   whose ID is public by design), the enquiry POSTs there as JSON.
// - Otherwise the enquiry is sent to the studio's WhatsApp number as a
//   pre-filled message (if configured), or the visitor's email app opens with
//   everything pre-filled and the UI reports a HANDOFF, never a "received"
//   success.
// To connect a provider later: set VITE_ENQUIRY_ENDPOINT in .env (see
// .env.example). NEVER put secrets in VITE_* vars — they ship in the bundle.

const ENV = (import.meta.env || {});
const ENDPOINT = (ENV.VITE_ENQUIRY_ENDPOINT || "").trim();

export const STAGES = ["Not yet built", "Under construction", "Ready / possession taken", "Renovation", "Not sure"];

const NAME_RE = /^[A-Za-z][A-Za-z .'-]{1,59}$/;
const LOCATION_RE = /^[A-Za-z0-9][A-Za-z0-9 ,./'-]{1,79}$/;
const AREA_RE = /^\d{1,6}(\.\d+)?\s*(sq\s?ft|sqft|sq\.?\s?m|sqm)?$/i;
const MESSAGE_MAX = 1000;

export function validateEnquiry(v) {
  const errors = {};

  const name = (v.name || "").trim();
  if (!name) errors.name = "Please tell us your name.";
  else if (!NAME_RE.test(name)) errors.name = "Name should be letters only (2–60 characters).";

  const raw = (v.phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  let phoneOk = false;
  if (raw.startsWith("+")) {
    // International format: + followed by 10–15 digits (covers +91 too).
    phoneOk = digits.length >= 10 && digits.length <= 15;
  } else {
    let d = digits;
    if (/^0\d{10}$/.test(d)) d = d.slice(1); // trunk prefix
    if (/^91\d{10}$/.test(d)) d = d.slice(2); // country code without +
    phoneOk = /^\d{10}$/.test(d);
  }
  if (!raw) errors.phone = "Please share a phone number.";
  else if (!phoneOk) errors.phone = "Enter a valid mobile number (10 digits, or +country code).";

  const email = (v.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.email = "That email doesn't look right.";

  if (!v.type) errors.type = "Choose a project type.";

  const location = (v.location || "").trim();
  if (!location) errors.location = "Where is the project?";
  else if (!LOCATION_RE.test(location)) errors.location = "Use letters/numbers only (2–80 characters).";

  const area = (v.area || "").trim();
  if (area && !AREA_RE.test(area)) errors.area = "Enter a number, e.g. 1200 or 1200 sqft.";

  const message = (v.message || "").trim();
  if (message.length > MESSAGE_MAX) errors.message = `Keep it under ${MESSAGE_MAX} characters (currently ${message.length}).`;

  return errors;
}

export function enquirySummary(v) {
  return [
    `Name: ${v.name}`,
    `Phone: ${v.phone}`,
    v.email ? `Email: ${v.email}` : null,
    `Project type: ${v.type}`,
    `Location: ${v.location}`,
    v.area ? `Approx. area: ${v.area}` : null,
    v.budget ? `Budget: ${v.budget}` : null,
    v.stage ? `Property stage: ${v.stage}` : null,
    v.source ? `Interested in: ${v.source}` : null,
    v.message ? `Requirements: ${v.message}` : null,
    v.attachmentCount > 0 ? `📎 ${v.attachmentCount} image(s)/reference(s) to share` : null,
    v.mapLink ? `📍 Map: ${v.mapLink}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function submitEnquiry(values) {
  const payload = {
    name: values.name.trim(),
    phone: values.phone.trim(),
    email: (values.email || "").trim(),
    type: values.type,
    location: values.location.trim(),
    area: (values.area || "").trim(),
    budget: values.budget || "",
    stage: values.stage || "",
    message: (values.message || "").trim(),
    source: values.source || "",
    attachmentCount: values.attachmentCount || 0,
    mapLink: (values.mapLink || "").trim(),
    page: window.location.href,
  };

  if (ENDPOINT) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`bad status ${res.status}`);
      return { channel: "endpoint", payload };
    } catch (err) {
      if (err?.name === "AbortError") throw new Error("The enquiry service took too long. Please try again, or call / email us directly.");
      throw new Error("The enquiry service didn't respond. Please try again, or call / email us directly.");
    } finally {
      clearTimeout(timer);
    }
  }

  // Primary: send enquiry via WhatsApp to the studio number (9921895264).
  const summary = enquirySummary(payload);
  const waText = `🏠 *New Project Enquiry*\n\n${summary}`;
  const waUrl = whatsappHref(waText);
  if (waUrl) {
    window.open(waUrl, "_blank", "noopener,noreferrer");
    return { channel: "whatsapp", payload };
  }

  // Fallback: hand the composed enquiry to the studio's inbox via the
  // visitor's own email app. Caller must show the HANDOFF state, not success.
  window.location.href = mailHref(
    `Project enquiry — ${payload.name} (${payload.type}, ${payload.location})`,
    enquirySummary(payload)
  );
  return { channel: "email", payload };
}

export function hasEndpoint() {
  return Boolean(ENDPOINT);
}
