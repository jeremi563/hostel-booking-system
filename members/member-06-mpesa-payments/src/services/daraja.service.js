export function normalizePhone(input) {
  const digits = String(input ?? '').replace(/\D/g, '');

  let phone = null;
  if (digits.length === 10 && digits.startsWith('0')) {
    phone = `254${digits.slice(1)}`;
  } else if (digits.length === 12 && digits.startsWith('254')) {
    phone = digits;
  }

  if (!phone || !/^254[17]\d{8}$/.test(phone)) {
    throw new Error('Invalid Kenyan phone number');
  }
  return phone;
}