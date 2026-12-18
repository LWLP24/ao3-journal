"use strict";
const message = document.querySelector("#message");
const emailForm = document.querySelector("#email-form");
const confirmForm = document.querySelector("#confirm-form");

if (emailForm) emailForm.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const response = await fetch(emailForm.dataset.action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: document.querySelector("#email").value }) });
    if (!response.ok) throw Error();
    message.textContent = "Wenn die Registrierung möglich ist, wurde ein Bestätigungslink verschickt.";
  } catch { message.textContent = "Die Anfrage konnte nicht verarbeitet werden. Bitte später erneut versuchen."; }
});

if (confirmForm) {
  const params = new URLSearchParams(location.hash.slice(1));
  const confirmation = params.get("token");
  const social = params.get("social") === "1";
  history.replaceState(null, "", "/confirm.html");
  if (social) document.querySelector("#password-fields").hidden = true;
  else document.querySelector("#password").required = true;
  confirmForm.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const response = await fetch("/api/register/complete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: confirmation, social, password: document.querySelector("#password").value }) });
      if (!response.ok) throw Error();
      location.href = "/";
    } catch { message.textContent = "Bestätigung fehlgeschlagen. Prüfe den Link oder melde dich mit einem bestehenden Konto an."; }
  });
}
