/**
 * Payment provider interface. Paystack is the first implementation; another
 * approved provider can be added without touching order or ledger code.
 *
 * IMPORTANT: which settlement model LCFG uses (Paystack split payments with
 * subaccounts vs. platform balance + Transfers) must be confirmed in writing
 * with the provider and checked against Bank of Ghana rules before going live.
 */
export type InitializeInput = {
  email: string;
  amountPesewas: number;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
  /** Seller's provider subaccount, if the split-payment model is approved. */
  subaccount?: string;
};

export type VerifiedPayment = {
  reference: string;
  status: 'success' | 'failed' | 'abandoned' | 'pending';
  amountPesewas: number;
  currency: string;
  providerTransactionId: string;
  channel: string | null;
  paidAt: string | null;
  raw: unknown;
};

export interface PaymentProvider {
  name: string;
  initialize(input: InitializeInput): Promise<{ authorizationUrl: string }>;
  verify(reference: string): Promise<VerifiedPayment>;
  verifyWebhookSignature(rawBody: string, signature: string | null): boolean;
}
