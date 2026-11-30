import nodemailer, { type SendMailOptions } from "nodemailer";

const isSmtpConfigured = (): boolean => Boolean(process.env.EMAIL_HOST?.trim());

// Configuración del transportador de correo usando variables de entorno.
const createTransporter = () =>
    nodemailer.createTransport({
        host: process.env.EMAIL_HOST,
        port: Number(process.env.EMAIL_PORT) || 587,
        secure:
            process.env.EMAIL_SECURE === "true" ||
            Number(process.env.EMAIL_PORT) === 465,
        auth:
            process.env.EMAIL_USER && process.env.EMAIL_PASS
                ? {
                      user: process.env.EMAIL_USER,
                      pass: process.env.EMAIL_PASS,
                  }
                : undefined,
    });

/**
 * Envía un correo de forma tolerante a fallos: si no hay SMTP configurado en el entorno
 * (EMAIL_HOST vacío) o falla la conexión SMTP, registra una advertencia sin abortar
 * la operación principal ni devolver HTTP 500.
 */
const sendMailSafe = async (mailOptions: SendMailOptions): Promise<boolean> => {
    if (!isSmtpConfigured()) {
        return false;
    }

    try {
        const transporter = createTransporter();
        await transporter.sendMail(mailOptions);
        return true;
    } catch (err) {
        console.warn("No se pudo enviar correo SMTP (operación continuada):", err);
        return false;
    }
};

/**
 * Envía un email de bienvenida al registro de usuario.
 */
export const sendRegistrationEmail = async (
    to: string,
    username: string,
): Promise<void> => {
    await sendMailSafe({
        from: process.env.EMAIL_FROM ?? "CITio Formosa <no-reply@citio.local>",
        to,
        subject: "Bienvenido a CITio — CIT Formosa",
        text: `Hola ${username},\n\nGracias por registrarte en CITio. Tu cuenta está activa.`,
    });
};

/**
 * Notifica al usuario el cambio de estado de una solicitud.
 */
export const sendSolicitudStatusEmail = async (
    to: string,
    solicitudId: number,
    estadoNombre: string,
): Promise<void> => {
    await sendMailSafe({
        from: process.env.EMAIL_FROM ?? "CITio Formosa <no-reply@citio.local>",
        to,
        subject: `Actualización de solicitud #${solicitudId}`,
        text: `Su solicitud con ID ${solicitudId} ha cambiado al estado: ${estadoNombre}.`,
    });
};

/**
 * Notifica a los administradores la nueva solicitud de acceso CIT.
 */
export const sendCitApplicationNotification = async (
    adminEmails: string[],
    applicationId: number,
) => {
    await sendMailSafe({
        from: process.env.EMAIL_FROM ?? "CITio Formosa <no-reply@citio.local>",
        to: adminEmails,
        subject: "Nueva solicitud de acceso CIT pendiente de revisión",
        text: `Se ha recibido una nueva solicitud de acceso al CIT (ID: ${applicationId}).\n\nRevisa la solicitud en el panel administrativo.`,
    });
};

/**
 * Envía un email con enlace de restablecimiento de contraseña.
 */
export const sendPasswordResetEmail = async (
    to: string,
    token: string,
): Promise<void> => {
    const baseUrl = process.env.FRONTEND_URL?.replace(/\/+$/, "") || "http://localhost:5173";
    const resetLink = `${baseUrl}/recuperar-password?token=${encodeURIComponent(token)}`;
    await sendMailSafe({
        from: process.env.EMAIL_FROM ?? "CITio Formosa <no-reply@citio.local>",
        to,
        subject: "Restablecimiento de contraseña — CITio",
        text: `Hola,\n\nPara restablecer tu contraseña, ingresá en el siguiente enlace (válido 15 minutos): ${resetLink}\n\nTambién podés copiar este código: ${token}\n\nSi no solicitaste este cambio, podés ignorar este mensaje.`,
    });
};

/**
 * Notifica al solicitante el resultado de su solicitud.
 */
export const sendCitApplicationResult = async (
    to: string,
    applicationId: number,
    approved: boolean,
    token?: string,
    rejectionReason?: string,
) => {
    const baseUrl = process.env.FRONTEND_URL?.replace(/\/+$/, "") || "http://localhost:5173";
    const subject = approved
        ? "Tu solicitud de acceso al sistema CIT fue aprobada"
        : "Actualización de tu solicitud de acceso CIT";
    const body = approved
        ? `Hola,\n\nTu solicitud (ID: ${applicationId}) ha sido aprobada.\n\nUtiliza el siguiente enlace para establecer tu contraseña: ${baseUrl}/activate-cit/${token}\n\nEste enlace es válido por 24 horas.\n\nSaludos.`
        : `Hola,\n\nTu solicitud (ID: ${applicationId}) ha sido rechazada.\n\nMotivo: ${rejectionReason}\n\nSi consideras que hay un error, por favor contacta al soporte.`;
    await sendMailSafe({
        from: process.env.EMAIL_FROM ?? "CITio Formosa <no-reply@citio.local>",
        to,
        subject,
        text: body,
    });
};
