import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import "./Login.css";
import logoCitio from "../../assets/logo-CITio.png";
import { getApiError } from "../../domain/errors";
import { env } from "../../lib/env";
import * as authService from "../../services/auth.service";
import { PasswordField } from "./PasswordField";

export const RecoverPassword = () => {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get("token") ?? "";
  const navigate = useNavigate();

  const [step, setStep] = useState<"request" | "reset">(
    initialToken ? "reset" : "request",
  );
  const [email, setEmail] = useState("");
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const handleRequestReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const msg = await authService.forgotPassword(email);
      setSuccessMsg(msg);
      setStep("reset");
    } catch (err) {
      setError(getApiError(err, "No se pudo procesar la solicitud de recuperación."));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const msg = await authService.resetPassword(token, newPassword);
      setSuccessMsg(msg);
      setTimeout(() => navigate("/login", { replace: true }), 1500);
    } catch (err) {
      setError(getApiError(err, "No se pudo actualizar la contraseña."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-container">
      <div id="stars" />
      <div id="stars2" />
      <div id="stars3" />

      <div className="login-wrapper">
        <div className="logo-container">
          <img src={logoCitio} alt="Logo CITio" className="login-logo" />
        </div>

        {step === "request" ? (
          <form className="form-card" onSubmit={handleRequestReset}>
            <p className="heading">Recuperar Contraseña</p>
            <p className="form-hint">
              Ingresá el correo electrónico con el que te registraste y te enviaremos un
              código para crear una nueva contraseña.
            </p>

            {error && (
              <div role="alert" className="error-badge">
                {error}
              </div>
            )}

            <div className="field">
              <label htmlFor="recover-email" className="field-label">
                Correo electrónico
              </label>
              <input
                id="recover-email"
                type="email"
                name="email"
                required
                autoComplete="email"
                placeholder="nombre@ejemplo.com"
                className="input-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="btn-group">
              <button type="submit" className="button1" disabled={loading}>
                {loading ? "Enviando…" : "Enviar código"}
              </button>
              <button
                type="button"
                className="button2"
                onClick={() => setStep("reset")}
              >
                Ya tengo un código
              </button>
            </div>
          </form>
        ) : (
          <form className="form-card" onSubmit={handleResetPassword}>
            <p className="heading">Nueva Contraseña</p>

            {successMsg && (
              <div role="status" className="warning-badge">
                {successMsg}
              </div>
            )}

            {error && (
              <div role="alert" className="error-badge">
                {error}
              </div>
            )}

            <div className="field">
              <label htmlFor="recover-token" className="field-label">
                Código de recuperación
              </label>
              <input
                id="recover-token"
                type="text"
                name="token"
                required
                placeholder="Pegá el código recibido por correo"
                className="input-field"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>

            <PasswordField
              id="recover-new-password"
              name="newPassword"
              label="Nueva contraseña"
              autoComplete="new-password"
              minLength={8}
              help="Mínimo 8 caracteres, incluyendo al menos una letra y un número."
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />

            <PasswordField
              id="recover-confirm-password"
              name="confirmPassword"
              label="Repetir nueva contraseña"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />

            <div className="btn-group">
              <button type="submit" className="button1" disabled={loading}>
                {loading ? "Guardando…" : "Guardar nueva contraseña"}
              </button>
              <button
                type="button"
                className="button2"
                onClick={() => setStep("request")}
              >
                Solicitar otro código
              </button>
            </div>
          </form>
        )}

        <div className="mt-3 flex flex-col items-center gap-2 text-xs">
          <Link to="/login" className="back-home">
            ← Volver a Iniciar Sesión
          </Link>
          <a
            href={`https://wa.me/${env.citWhatsappNumber}?text=${encodeURIComponent(
              "Hola, necesito ayuda para recuperar el acceso a mi cuenta de CITio.",
            )}`}
            target="_blank"
            rel="noreferrer"
            className="text-cit-accent-emphasis hover:underline"
          >
            ¿Problemas para ingresar? Pedí ayuda por WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
};
