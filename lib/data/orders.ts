/**
 * Orders must always be selected with explicit columns: the delivery OTP
 * column is not readable by clients (only the buyer gets it via my_delivery_otp).
 */
export const ORDER_COLS =
  'id, order_number, type, buyer_id, seller_id, city_id, fulfilment, delivery_address, buyer_phone, notes, status, subtotal_pesewas, delivery_fee_pesewas, total_pesewas, paid_at, delivered_at, auto_confirm_at, completed_at, eligible_at, released_at, created_at';

export type OrderRow = {
  id: string;
  order_number: string;
  type: string;
  buyer_id: string;
  seller_id: string;
  city_id: number | null;
  fulfilment: 'delivery' | 'pickup';
  delivery_address: string | null;
  buyer_phone: string | null;
  notes: string | null;
  status: string;
  subtotal_pesewas: number;
  delivery_fee_pesewas: number;
  total_pesewas: number;
  paid_at: string | null;
  delivered_at: string | null;
  auto_confirm_at: string | null;
  completed_at: string | null;
  eligible_at: string | null;
  released_at: string | null;
  created_at: string;
  order_items?: { title_snapshot: string; quantity: number; unit_price_pesewas: number; product_id: string | null }[];
};

/** Next Monday (Africa/Accra = UTC+0, no DST). Holiday shifting is handled by the payout job. */
export function nextMonday(from = new Date()): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const add = ((8 - d.getUTCDay()) % 7) || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d;
}
