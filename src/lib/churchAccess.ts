export const churchCreationUrl = "https://www.tchurchapp.com/sign-up?redirect_url=%2Fonboarding%3Fintent%3Dcreate&lang=es";
export const accessEmailMessage = "Escribe un correo válido, por ejemplo nombre@iglesia.org.";

export function isValidAccessEmail(value: string) {
  const email = value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return false;
  const [name, domain] = email.split("@");
  return !name.startsWith(".") && !name.endsWith(".") && !name.includes("..") &&
    domain.split(".").every(label => label.length > 0 && label.length <= 63 &&
      !label.startsWith("-") && !label.endsWith("-") && /^[\p{L}\p{N}-]+$/u.test(label));
}

export function hasAccessHistory() {
  return typeof window !== "undefined" && Number(window.history.state?.idx) > 0;
}
