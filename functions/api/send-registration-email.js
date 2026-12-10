import { WorkerMailer } from 'worker-mailer';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function cleanString(value, maxLen = 200) {
  return String(value ?? '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeHeaderValue(value, maxLen = 160) {
  return cleanString(value, maxLen).replace(/[\r\n]+/g, ' ');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto JSON.' };
  }

  const fullName = sanitizeHeaderValue(raw.fullName, 120);
  const email = sanitizeHeaderValue(raw.email, 160).toLowerCase();
  const dni = cleanString(raw.dni, 20);
  const distance = sanitizeHeaderValue(raw.distance, 60);

  if (!fullName) {
    return { error: 'Falta el nombre completo del participante (fullName).' };
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    return { error: 'El correo electrónico del participante (email) es inválido.' };
  }
  if (!dni) {
    return { error: 'Falta el DNI del participante (dni).' };
  }
  if (!distance) {
    return { error: 'Falta la distancia seleccionada (distance).' };
  }

  const receiptUrlRaw = cleanString(raw.receiptUrl, 500);
  const receiptUrl = /^https?:\/\//i.test(receiptUrlRaw) ? receiptUrlRaw : '';

  const installmentsTotal = Number(raw.installmentsTotal) || 1;
  const discountPercentApplied = Number(raw.discountPercentApplied) || 0;

  return {
    data: {
      raceTitle: sanitizeHeaderValue(raw.raceTitle || 'RETO AL FILO', 120),
      code: sanitizeHeaderValue(raw.code, 40),
      fullName,
      email,
      dni,
      birthDate: cleanString(raw.birthDate, 30),
      gender: cleanString(raw.gender, 30),
      phone: cleanString(raw.phone, 40),
      city: cleanString(raw.city, 100),
      team: cleanString(raw.team, 100) || 'Sin agrupación',
      shirtSize: cleanString(raw.shirtSize, 20),
      bloodType: cleanString(raw.bloodType, 20),
      emergencyContactName: cleanString(raw.emergencyContactName, 120),
      emergencyContactPhone: cleanString(raw.emergencyContactPhone, 40),
      medicalNotes: cleanString(raw.medicalNotes, 400),
      distance,
      paymentPlan: cleanString(raw.paymentPlan, 30) || 'total',
      installmentsTotal,
      installmentAmount: cleanString(raw.installmentAmount, 40),
      originalPrice: cleanString(raw.originalPrice, 40),
      finalAmount: cleanString(raw.finalAmount || raw.priceSnapshot, 40),
      discountSource: cleanString(raw.discountSource, 30),
      discountPercentApplied,
      couponCode: cleanString(raw.couponCode, 40),
      isLocalResident: Boolean(raw.isLocalResident),
      receiptUrl,
    },
  };
}

function buildPaymentSummary(data) {
  const parts = [];
  if (data.finalAmount) {
    parts.push(`Monto final: ${data.finalAmount}`);
  }
  if (data.discountSource === 'coupon' && data.couponCode) {
    parts.push(`Cupón ${data.couponCode} (-${data.discountPercentApplied}%)`);
  } else if (data.isLocalResident && data.discountPercentApplied > 0) {
    parts.push(`Descuento residente (-${data.discountPercentApplied}% · Verificar DNI)`);
  }
  if (data.paymentPlan === 'cuotas' && data.installmentsTotal > 1) {
    parts.push(
      `Plan en ${data.installmentsTotal} cuotas (Cuota 1/${data.installmentsTotal}: ${
        data.installmentAmount || '-'
      })`
    );
  } else if (data.discountSource === 'coupon' && data.discountPercentApplied >= 100) {
    parts.push('Inscripción bonificada 100%');
  } else {
    parts.push('Pago total');
  }
  return parts.join(' · ');
}

function buildParticipantEmail(data) {
  const paymentSummary = buildPaymentSummary(data);
  const subject = `Confirmación de inscripción — ${data.raceTitle}${data.code ? ` (${data.code})` : ''}`;

  const textLines = [
    `¡Hola ${data.fullName}!`,
    '',
    `Recibimos correctamente tu inscripción a ${data.raceTitle}.`,
    '',
    'Resumen de tu inscripción:',
    data.code ? `- Código de inscripción: ${data.code}` : null,
    `- Distancia: ${data.distance}`,
    `- DNI: ${data.dni}`,
    data.gender ? `- Género: ${data.gender}` : null,
    data.birthDate ? `- Fecha de nacimiento: ${data.birthDate}` : null,
    data.shirtSize ? `- Talle de remera: ${data.shirtSize}` : null,
    data.city ? `- Localidad: ${data.city}` : null,
    data.team ? `- Agrupación / Team: ${data.team}` : null,
    paymentSummary ? `- Pago: ${paymentSummary}` : null,
    '',
    'Nuestro equipo revisará los datos y el comprobante adjunto para validar tu inscripción.',
    'Conservá tu código de inscripción para futuras consultas y retiro de kit.',
    '',
    `Saludos,`,
    `Organización ${data.raceTitle}`,
  ].filter((line) => line !== null);

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #18181b; max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e4e4e7;">
      <h2 style="margin: 0 0 12px; color: #111827;">¡Inscripción recibida!</h2>
      <p style="margin: 0 0 16px; line-height: 1.5;">
        Hola <strong>${escapeHtml(data.fullName)}</strong>, recibimos correctamente tu inscripción a <strong>${escapeHtml(data.raceTitle)}</strong>.
      </p>
      ${
        data.code
          ? `<div style="margin: 0 0 18px; padding: 12px 16px; background: #18181b; color: #f4f4f5; font-family: monospace; font-size: 16px;">
              Código de inscripción: <strong>${escapeHtml(data.code)}</strong>
            </div>`
          : ''
      }
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 18px;">
        <tbody>
          <tr><td style="padding: 6px 0; color: #52525b;">Distancia</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(data.distance)}</td></tr>
          <tr><td style="padding: 6px 0; color: #52525b;">DNI</td><td style="padding: 6px 0;">${escapeHtml(data.dni)}</td></tr>
          ${data.gender ? `<tr><td style="padding: 6px 0; color: #52525b;">Género</td><td style="padding: 6px 0;">${escapeHtml(data.gender)}</td></tr>` : ''}
          ${data.birthDate ? `<tr><td style="padding: 6px 0; color: #52525b;">Fecha de nacimiento</td><td style="padding: 6px 0;">${escapeHtml(data.birthDate)}</td></tr>` : ''}
          ${data.shirtSize ? `<tr><td style="padding: 6px 0; color: #52525b;">Talle de remera</td><td style="padding: 6px 0;">${escapeHtml(data.shirtSize)}</td></tr>` : ''}
          ${data.city ? `<tr><td style="padding: 6px 0; color: #52525b;">Localidad</td><td style="padding: 6px 0;">${escapeHtml(data.city)}</td></tr>` : ''}
          ${data.team ? `<tr><td style="padding: 6px 0; color: #52525b;">Agrupación / Team</td><td style="padding: 6px 0;">${escapeHtml(data.team)}</td></tr>` : ''}
          <tr><td style="padding: 6px 0; color: #52525b;">Pago</td><td style="padding: 6px 0;">${escapeHtml(paymentSummary)}</td></tr>
        </tbody>
      </table>
      <p style="margin: 0 0 12px; font-size: 13px; color: #3f3f46; line-height: 1.5;">
        Nuestro equipo revisará los datos y el comprobante adjunto para validar tu inscripción. Conservá tu código para consultas y retiro de kit.
      </p>
      <p style="margin: 16px 0 0; font-size: 13px; color: #52525b;">
        Organización ${escapeHtml(data.raceTitle)}
      </p>
    </div>
  `.trim();

  return { subject, text: textLines.join('\n'), html };
}

function buildAdminEmail(data) {
  const paymentSummary = buildPaymentSummary(data);
  const subject = `Nueva inscripción ${data.distance} — ${data.fullName}${data.code ? ` (${data.code})` : ''}`;

  const rows = [
    ['Carrera', data.raceTitle],
    ['Código', data.code || '-'],
    ['Nombre y Apellido', data.fullName],
    ['DNI', data.dni],
    ['Email', data.email],
    ['Teléfono / WhatsApp', data.phone || '-'],
    ['Distancia', data.distance],
    ['Género', data.gender || '-'],
    ['Fecha de nacimiento', data.birthDate || '-'],
    ['Localidad', data.city || '-'],
    ['Agrupación / Team', data.team || 'Sin agrupación'],
    ['Talle de remera', data.shirtSize || '-'],
    ['Grupo sanguíneo', data.bloodType || '-'],
    ['Contacto de emergencia', data.emergencyContactName || '-'],
    ['Tel. de emergencia', data.emergencyContactPhone || '-'],
    ['Observaciones médicas', data.medicalNotes || 'Sin observaciones'],
    ['Resumen de pago', paymentSummary],
    [
      'Comprobante',
      data.receiptUrl ||
        (data.discountSource === 'coupon' && data.discountPercentApplied >= 100
          ? 'Bonificado 100% (Sin comprobante)'
          : 'No adjuntado'),
    ],
  ];

  const text = [
    `Nueva inscripción registrada en ${data.raceTitle}`,
    '',
    ...rows.map(([label, value]) => `- ${label}: ${value}`),
  ].join('\n');

  const htmlRows = rows
    .map(([label, value]) => {
      const renderedValue =
        label === 'Comprobante' && data.receiptUrl
          ? `<a href="${escapeHtml(data.receiptUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 6px 12px; background: #18181b; color: #f97316; text-decoration: none; font-weight: bold; border-radius: 6px; border: 1px solid #f97316;">Ver comprobante</a>`
          : escapeHtml(value);
      return `<tr><td style="padding: 6px 10px; border-bottom: 1px solid #e4e4e7; color: #52525b; width: 38%;">${escapeHtml(label)}</td><td style="padding: 6px 10px; border-bottom: 1px solid #e4e4e7; color: #18181b;">${renderedValue}</td></tr>`;
    })
    .join('');

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #18181b; max-width: 680px; margin: 0 auto; padding: 20px; background: #ffffff; border: 1px solid #e4e4e7;">
      <h2 style="margin: 0 0 14px; color: #111827;">Nueva inscripción — ${escapeHtml(data.raceTitle)}</h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tbody>${htmlRows}</tbody>
      </table>
    </div>
  `.trim();

  return { subject, text, html };
}

export async function onRequestPost(context) {
  const smtpUser = sanitizeHeaderValue(context.env?.SMTP_USER, 160);
  const smtpPass = String(context.env?.SMTP_PASS ?? '').replace(/\s+/g, '');
  const smtpFromName = sanitizeHeaderValue(context.env?.SMTP_FROM_NAME || 'Reto al Filo', 100);
  const adminNotifyEmail = sanitizeHeaderValue(
    context.env?.ADMIN_NOTIFY_EMAIL || smtpUser,
    160
  );

  if (!smtpUser || !smtpPass) {
    console.error('[send-registration-email] Faltan variables SMTP_USER o SMTP_PASS en context.env.');
    return jsonResponse(
      { ok: false, error: 'Configuración SMTP incompleta en el servidor.' },
      500
    );
  }

  let rawBody;
  try {
    rawBody = await context.request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Payload JSON inválido.' }, 400);
  }

  const parsed = normalizePayload(rawBody);
  if (parsed.error) {
    return jsonResponse({ ok: false, error: parsed.error }, 400);
  }

  const data = parsed.data;
  const participantMail = buildParticipantEmail(data);
  const adminMail = buildAdminEmail(data);

  let mailer = null;
  try {
    mailer = await WorkerMailer.connect({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      startTls: false,
      authType: ['plain', 'login'],
      credentials: {
        username: smtpUser,
        password: smtpPass,
      },
      socketTimeoutMs: 15000,
      responseTimeoutMs: 15000,
    });

    await mailer.send({
      from: { name: smtpFromName, email: smtpUser },
      to: { name: data.fullName, email: data.email },
      reply: { name: smtpFromName, email: adminNotifyEmail },
      subject: participantMail.subject,
      text: participantMail.text,
      html: participantMail.html,
    });

    await mailer.send({
      from: { name: smtpFromName, email: smtpUser },
      to: { name: smtpFromName, email: adminNotifyEmail },
      reply: { name: data.fullName, email: data.email },
      subject: adminMail.subject,
      text: adminMail.text,
      html: adminMail.html,
    });

    return jsonResponse({
      ok: true,
      sentTo: {
        participant: data.email,
        admin: adminNotifyEmail,
      },
    });
  } catch (err) {
    console.error('[send-registration-email] Error enviando correos SMTP:', {
      message: err?.message || String(err),
    });
    return jsonResponse(
      {
        ok: false,
        error: 'No se pudieron enviar los correos de notificación por SMTP.',
      },
      502
    );
  } finally {
    if (mailer) {
      try {
        await mailer.close();
      } catch {
        // Ignorar errores al cerrar el socket SMTP
      }
    }
  }
}
