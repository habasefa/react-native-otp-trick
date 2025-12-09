export type OTPStatus = 'pending' | 'sending' | 'sent' | 'failed';

export interface OTPRequest {
  id: string;
  phone_number: string;
  otp: string;
  purpose?: string;
  status?: OTPStatus;
  created_at: string;
  expires_at?: string;
}

export interface OTPQueueItem {
  id: string;
  phone_number: string;
  otp: string;
  purpose?: string;
  status: OTPStatus;
  created_at: string;
  expires_at?: string;
  sent_at?: string;
  failed_at?: string;
  error_message?: string;
  retry_count?: number;
}

export interface OTPApiResponse {
  requests: OTPRequest[];
}

