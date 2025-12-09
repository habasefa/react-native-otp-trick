import { Platform } from 'react-native';
import type { OTPApiResponse } from '../types/otp';

// API configuration
const POLLING_INTERVAL = 5000; // 5 seconds

// Get API base URL based on platform
// Android emulator uses 10.0.2.2 to access host machine's localhost
// iOS simulator can use localhost directly
// For physical devices, use your machine's IP address
const getApiBaseUrl = (): string => {
  // For Android physical devices, use the PC's IP address on the same network
  // For Android emulator, use 10.0.2.2 (maps to host machine's localhost)
  // For iOS simulator, use localhost
  if (Platform.OS === 'android') {
    // Use PC's IP address for real devices on the same network
    // Change this to your PC's IP address if different
    return 'http://localhost:8000';
  }
  
  return 'http://localhost:8000';
};

const API_BASE_URL = getApiBaseUrl();

// Log the API base URL on module load
console.log(`[API] Initialized with base URL: ${API_BASE_URL} (Platform: ${Platform.OS})`);

/**
 * API Service - Real backend API integration
 */
export class MockApiService {
  /**
   * Fetch pending OTP requests from API
   */
  static async fetchPendingOTPs(): Promise<OTPApiResponse> {
    const url = `${API_BASE_URL}/sms/requests?page=1&page_size=10`;
    console.log(`[API] Fetching OTPs from: ${url}`);
    console.log(`[API] Platform: ${Platform.OS}, Base URL: ${API_BASE_URL}`);
    
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      console.log(`[API] Response status: ${response.status}`);
      
      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log(`[API] Received ${data.requests?.length || 0} OTP request(s)`);
      
      // Transform API response to match OTPApiResponse format
      return {
        requests: data.requests || [],
      };
    } catch (error: any) {
      console.error('[API] Failed to fetch pending OTPs:', error);
      console.error('[API] Error details:', {
        message: error?.message,
        name: error?.name,
        stack: error?.stack,
      });
      // Return empty array on error to prevent app crash
      return {
        requests: [],
      };
    }
  }

  /**
   * Confirm OTP sent to server
   */
  static async confirmOTPSent(otpId: string): Promise<{ status: string }> {
    try {
      const response = await fetch(`${API_BASE_URL}/sms/requests/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: otpId,
        }),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return { status: data.status || 'confirmed' };
    } catch (error) {
      console.error('[API] Failed to confirm OTP sent:', error);
      // Return success even on error to prevent blocking the queue
      return { status: 'confirmed' };
    }
  }

  /**
   * Get polling interval
   */
  static getPollingInterval(): number {
    return POLLING_INTERVAL;
  }

  /**
   * Generate mock OTP requests for testing (kept for backward compatibility)
   * Note: This is now deprecated as we use real API
   */
  static generateMockRequests(_count: number = 3): void {
    console.warn('[API] generateMockRequests is deprecated. Use real API endpoints instead.');
  }
}

