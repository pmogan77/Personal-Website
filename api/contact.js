// Vercel function: receives the contact form and emails it through Resend.
// Required environment variables: RESEND_API_KEY, CONTACT_TO_EMAIL

const LIMITS = { name: 100, email: 254, subject: 150, message: 5000 };
const EMAIL_PATTERN = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  // Requiring JSON stops other sites from posting here with a plain form.
  if (!(req.headers["content-type"] || "").startsWith("application/json")) {
    return res.status(415).json({ error: "Expected JSON." });
  }

  let body;
  try {
    body = req.body; // Vercel throws here if the JSON is malformed
  } catch {
    return res.status(400).json({ error: "Invalid request." });
  }
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Invalid request." });
  }

  // Hidden field that people never see. Pretend success so bots move on.
  if (body.website) {
    return res.status(200).json({ ok: true });
  }

  const fields = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    if (!value || value.length > max) {
      return res.status(400).json({ error: `Please check the ${key} field.` });
    }
    // Only the message may span lines.
    fields[key] = key === "message" ? value : value.replace(/\s+/g, " ");
  }
  if (!EMAIL_PATTERN.test(fields.email)) {
    return res.status(400).json({ error: "Please check the email field." });
  }

  const { RESEND_API_KEY, CONTACT_TO_EMAIL } = process.env;
  if (!RESEND_API_KEY || !CONTACT_TO_EMAIL) {
    console.error("Contact form: missing environment variables.");
    return res.status(500).json({ error: "Message could not be sent." });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Portfolio Contact <onboarding@resend.dev>",
        to: [CONTACT_TO_EMAIL],
        reply_to: fields.email,
        subject: `Portfolio message: ${fields.subject}`,
        // Plain text only, so submitted HTML is never rendered.
        text: `Name: ${fields.name}\nEmail: ${fields.email}\nSubject: ${fields.subject}\n\n${fields.message}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error("Contact form: Resend returned", response.status);
      return res.status(502).json({ error: "Message could not be sent." });
    }
  } catch (err) {
    console.error("Contact form: request failed:", err.name);
    return res.status(502).json({ error: "Message could not be sent." });
  }

  return res.status(200).json({ ok: true });
};
