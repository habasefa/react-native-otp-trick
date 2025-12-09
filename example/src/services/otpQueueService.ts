import { SendDirectSms } from 'react-native-send-direct-sms';
import { StorageService } from './storage';
import { MockApiService } from './api';
import type { OTPQueueItem, OTPStatus } from '../types/otp';
import { parsePhoneNumber } from 'libphonenumber-js';
import { Platform } from 'react-native';

export class OTPQueueService {
  private static isProcessing = false;
  private static pollingInterval: ReturnType<typeof setInterval> | null = null;
  private static listeners: Set<(queue: OTPQueueItem[]) => void> = new Set();

  /**
   * Start polling for new OTP requests
   */
  static async startPolling(): Promise<void> {
    if (this.pollingInterval) {
      return; // Already polling
    }

    // Initial fetch
    await this.fetchAndProcessOTPs();

    // Set up polling
    this.pollingInterval = setInterval(async () => {
      await this.fetchAndProcessOTPs();
    }, MockApiService.getPollingInterval());
  }

  /**
   * Stop polling
   */
  static stopPolling(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  /**
   * Fetch OTPs from API and add to queue
   */
  private static async fetchAndProcessOTPs(): Promise<void> {
    try {
      const response = await MockApiService.fetchPendingOTPs();
      
      if (response.requests && response.requests.length > 0) {
        // Convert API requests to queue items
        const queueItems: OTPQueueItem[] = response.requests.map(req => ({
          id: req.id,
          phone_number: req.phone_number,
          otp: req.otp,
          purpose: req.purpose,
          status: (req.status as OTPStatus) || 'pending',
          created_at: req.created_at,
          expires_at: req.expires_at,
          retry_count: 0,
        }));

        // Upsert to storage (idempotent)
        await StorageService.upsertOTPItems(queueItems);
        
        // Notify listeners
        this.notifyListeners();
      }

      // Process queue if not already processing
      if (!this.isProcessing) {
        this.processQueue();
      }
    } catch (error) {
      console.error('Error fetching OTPs:', error);
    }
  }

  /**
   * Process the OTP queue - send OTPs one by one
   */
  private static async processQueue(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      const queue = await StorageService.getOTPQueue();
      
      // Find the next item to process (pending or already marked as sending)
      const pendingItem = queue.find(item => item.status === 'pending');
      const sendingItem = queue.find(item => item.status === 'sending');
      const itemToProcess = pendingItem || sendingItem;
      
      if (!itemToProcess) {
        this.isProcessing = false;
        return;
      }

      // Mark as sending
      await StorageService.updateOTPItem(itemToProcess.id, {
        status: 'sending',
      });
      this.notifyListeners();

      // Send SMS
      try {
        // Format phone number for Android SMS
        // Android's SmsManager typically requires numbers without the + prefix
        let formattedNumber = itemToProcess.phone_number.trim();
        let androidNumber = formattedNumber;
        
        // Handle Ethiopia phone number formats
        if (formattedNumber.startsWith('+251')) {
          // Remove + for Android: +251991150331 -> 251991150331
          androidNumber = formattedNumber.substring(1);
        } else if (formattedNumber.startsWith('251')) {
          // Already in format without +
          androidNumber = formattedNumber;
        } else if (formattedNumber.startsWith('0')) {
          // Local format (091150331) -> 25191150331
          androidNumber = '251' + formattedNumber.substring(1);
        } else if (formattedNumber.startsWith('9')) {
          // Missing country code (91150331) -> 25191150331
          androidNumber = '251' + formattedNumber;
        }
        
        // Validate the international format for logging
        try {
          const parsed = parsePhoneNumber('+' + androidNumber);
          const isValid = parsed.isValid();
          console.log(`[OTP] Phone number: ${itemToProcess.phone_number} -> Android format: ${androidNumber} (valid: ${isValid})`);
          
          if (!isValid) {
            console.warn(`[OTP] Warning: Phone number may be invalid: ${androidNumber}`);
          }
        } catch (error) {
          console.log('[OTP] Phone parsing error (continuing anyway):', error);
        }

        const message = `Your OTP is: ${itemToProcess.otp}. Valid for 10 minutes.`;
        
        console.log(`[OTP] Attempting to send SMS to: ${androidNumber} (Android format)`);
        console.log(`[OTP] Message: ${message}`);
        console.log(`[OTP] Platform: ${Platform.OS}`);
        
        // Send SMS using Android format (without +)
        const result = await SendDirectSms(androidNumber, message);
        console.log(`[OTP] SendDirectSms result:`, result);

        // Mark as sent
        await StorageService.updateOTPItem(itemToProcess.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
        });

        // Confirm to server
        await MockApiService.confirmOTPSent(itemToProcess.id);

        console.log(`[OTP] ✅ OTP sent successfully to ${formattedNumber}`);
      } catch (error: any) {
        // Mark as failed
        const retryCount = (itemToProcess.retry_count || 0) + 1;
        const errorMessage = error?.message || error?.toString() || 'Failed to send SMS';
        
        await StorageService.updateOTPItem(itemToProcess.id, {
          status: 'failed',
          failed_at: new Date().toISOString(),
          error_message: errorMessage,
          retry_count: retryCount,
        });

        console.error(`[OTP] ❌ Failed to send OTP to ${itemToProcess.phone_number}:`, error);
        console.error(`[OTP] Error details:`, JSON.stringify(error, null, 2));
      }

      this.notifyListeners();

      // Process next item after a short delay
      setTimeout(() => {
        this.isProcessing = false;
        this.processQueue();
      }, 1000);
    } catch (error) {
      console.error('Error processing queue:', error);
      this.isProcessing = false;
    }
  }

  /**
   * Subscribe to queue updates
   */
  static subscribe(listener: (queue: OTPQueueItem[]) => void): () => void {
    this.listeners.add(listener);
    
    // Immediately call with current queue
    StorageService.getOTPQueue().then(listener);

    // Return unsubscribe function
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Notify all listeners of queue changes
   */
  private static async notifyListeners(): Promise<void> {
    const queue = await StorageService.getOTPQueue();
    this.listeners.forEach(listener => listener(queue));
  }

  /**
   * Get current queue
   */
  static async getQueue(): Promise<OTPQueueItem[]> {
    return await StorageService.getOTPQueue();
  }

  /**
   * Manually trigger queue processing
   */
  static async triggerProcessing(): Promise<void> {
    if (!this.isProcessing) {
      await this.processQueue();
    }
  }

  /**
   * Retry a failed OTP
   */
  static async retryOTP(id: string): Promise<void> {
    await StorageService.updateOTPItem(id, {
      status: 'pending',
      error_message: undefined,
    });
    this.notifyListeners();
    await this.triggerProcessing();
  }
}

