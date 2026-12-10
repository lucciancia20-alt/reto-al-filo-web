import emailjs from '@emailjs/browser';
import { resolveFrozenRegistrationPricing } from '../data/raceConfig';

export const EMAILJS_SERVICE_ID = 'service_g95to2m';
export const EMAILJS_TEMPLATE_ID = 'template_huzo9hw';
export const EMAILJS_PUBLIC_KEY = 'CFqaVqNNdftgIXIYp';
export const DEFAULT_NOTIFICATION_EMAIL = 'lciancia1972@gmail.com';

if (EMAILJS_PUBLIC_KEY) {
  emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
}

/**
 * Normaliza el correo de destino aplicando fallback seguro al email por defecto.
 */
export function resolveNotificationEmail(rawEmail) {
  return String(rawEmail ?? '').trim() || DEFAULT_NOTIFICATION_EMAIL;
}

/**
 * Envía los correos de inscripción (confirmación al participante + aviso a la organización)
 * mediante la Cloudflare Pages Function `/api/send-registration-email`.
 */
export async function sendRegistrationEmailViaApi({
  registration,
  uploadedUrl = '',
  raceTitle = '',
}) {
  const payload = {
    raceTitle: String(raceTitle || '').trim() || 'RETO AL FILO',
    code: registration?.code || '',
    fullName: registration?.fullName || '',
    email: registration?.email || '',
    dni: registration?.dni || '',
    birthDate: registration?.birthDate || '',
    gender: registration?.gender || '',
    phone: registration?.phone || '',
    city: registration?.city || '',
    team: registration?.team || '',
    shirtSize: registration?.shirtSize || '',
    bloodType: registration?.bloodType || '',
    emergencyContactName: registration?.emergencyContactName || '',
    emergencyContactPhone: registration?.emergencyContactPhone || '',
    medicalNotes: registration?.medicalNotes || '',
    distance: registration?.distance || '',
    paymentPlan: registration?.paymentPlan || 'total',
    installmentsTotal: registration?.installmentsTotal || 1,
    installmentAmount: registration?.installmentAmount || '',
    originalPrice: registration?.originalPrice || '',
    finalAmount: registration?.finalAmount || registration?.priceSnapshot || '',
    discountSource: registration?.discountSource || '',
    discountPercentApplied: registration?.discountPercentApplied || 0,
    couponCode: registration?.couponCode || '',
    isLocalResident: Boolean(registration?.isLocalResident),
    receiptUrl: registration?.receiptUrl || uploadedUrl || '',
  };

  const response = await fetch('/api/send-registration-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data?.ok) {
    const errorMsg =
      data?.error || `Error HTTP ${response.status} al enviar los correos de inscripción.`;
    throw new Error(errorMsg);
  }

  return data;
}

/**
 * Envía la notificación de inscripción vía EmailJS con logs de diagnóstico completos.
 */
export async function sendRegistrationNotificationEmail({
  notificationEmail,
  registration,
  uploadedUrl = '',
  raceTitle = '',
}) {
  const toEmail = resolveNotificationEmail(notificationEmail);
  const runnerEmail = String(registration?.email || '').trim();
  const pricing = resolveFrozenRegistrationPricing(registration);
  const baseDistance = registration?.distance || '-';
  const planSuffix =
    pricing.paymentPlan === 'cuotas'
      ? ` · ${pricing.installmentsTotal} CUOTAS (Cuota 1/${pricing.installmentsTotal}: ${pricing.installmentAmount} de ${pricing.finalAmount})`
      : '';
  const discountLabel =
    pricing.discountSource === 'coupon'
      ? ` · ${pricing.finalAmount} (${pricing.badgeText})`
      : pricing.isLocalResident
        ? ` · ${pricing.finalAmount} (${pricing.badgeText} - Verificar DNI)`
        : '';
  const distanceSummary = `${baseDistance}${discountLabel}${planSuffix}`;
  const isFreeCoupon = pricing.discountSource === 'coupon' && pricing.discountPercentApplied >= 100;

  const templateParams = {
    to_email: toEmail,
    email: toEmail,
    reply_to: runnerEmail || toEmail,
    carrera: String(raceTitle || '').trim() || 'RETO AL FILO',
    codigo: registration?.code || '-',
    nombre: registration?.fullName || '-',
    distancia: distanceSummary,
    dni: registration?.dni || '-',
    categoria: registration?.gender || '-',
    celular: registration?.phone || '-',
    localidad: registration?.city || '-',
    team: String(registration?.team || '').trim() || 'Sin agrupación',
    remera: registration?.shirtSize || '-',
    comprobante_url:
      registration?.receiptUrl ||
      uploadedUrl ||
      (isFreeCoupon ? 'Bonificado 100% (Sin comprobante)' : 'Pendiente de adjuntar'),
  };

  try {
    return await emailjs.send(
      EMAILJS_SERVICE_ID,
      EMAILJS_TEMPLATE_ID,
      templateParams,
      { publicKey: EMAILJS_PUBLIC_KEY }
    );
  } catch (err) {
    console.error('[Reto al Filo] Error en envío EmailJS:', {
      status: err?.status,
      text: err?.text,
      err,
    });
    throw err;
  }
}

/**
 * Envía aviso por EmailJS a la organización cuando un corredor sube la Cuota 2/3 o Cuota 3/3.
 */
export async function sendInstallmentNotificationEmail({
  notificationEmail,
  submission,
  uploadedUrl = '',
  raceTitle = '',
}) {
  const toEmail = resolveNotificationEmail(notificationEmail);
  const instNum = Number(submission?.installmentNumber) || 2;

  const templateParams = {
    to_email: toEmail,
    email: toEmail,
    reply_to: toEmail,
    carrera: String(raceTitle || '').trim() || 'RETO AL FILO',
    codigo: submission?.code || 'Por DNI',
    nombre: submission?.fullName || '-',
    distancia: `CUOTA ${instNum} DE 3`,
    dni: submission?.dni || '-',
    categoria: '-',
    celular: '-',
    localidad: '-',
    team: `Pago de Cuota ${instNum}/3`,
    remera: '-',
    comprobante_url: submission?.receiptUrl || uploadedUrl || 'Pendiente de adjuntar',
  };

  try {
    return await emailjs.send(
      EMAILJS_SERVICE_ID,
      EMAILJS_TEMPLATE_ID,
      templateParams,
      { publicKey: EMAILJS_PUBLIC_KEY }
    );
  } catch (err) {
    console.error('[Reto al Filo] Error en envío EmailJS de cuota:', {
      status: err?.status,
      text: err?.text,
      err,
    });
    throw err;
  }
}
