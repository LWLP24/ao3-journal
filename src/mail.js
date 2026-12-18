import nodemailer from "nodemailer";

export async function sendConfirmation(email, url) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) throw new Error("E-Mail-Versand ist nicht konfiguriert");
  const secure = process.env.SMTP_SECURE === "true";
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || (secure ? 465 : 587)),
    secure,
    requireTLS: !secure,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM, to: email, subject: "Reading Journal – E-Mail bestätigen",
    text: `Bitte bestätige deine E-Mail-Adresse über diesen Link:\n\n${url}\n\nDer Link ist 30 Minuten gültig. Wenn du die Anmeldung nicht begonnen hast, ignoriere diese Nachricht.`
  });
}
