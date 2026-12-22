/* Optional email through Resend (https://resend.com). Without RESEND_API_KEY the
   app still works: invite links are shown to the owner to share by hand. */

export const mailEnabled = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function sendMail({ to, subject, text, buttonText, buttonUrl }) {
  if (!mailEnabled()) return false;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1c2b33;line-height:1.5">
    ${text.split('\n').map(p => `<p>${esc(p)}</p>`).join('')}
    ${buttonUrl ? `<p><a href="${esc(buttonUrl)}" style="display:inline-block;background:#0F4A5E;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(buttonText)}</a></p><p style="font-size:13px;color:#667">${esc(buttonUrl)}</p>` : ''}
    <p style="font-size:12px;color:#889">DutyDeck</p></div>`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html, text: text + (buttonUrl ? `\n\n${buttonUrl}` : '') }),
      signal: AbortSignal.timeout(10000)
    });
    if (!r.ok) { console.error('mail failed', r.status, await r.text().catch(() => '')); return false; }
    return true;
  } catch (e) {
    console.error('mail failed', e.message);
    return false;
  }
}
