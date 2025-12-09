import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

const LINKING_ERROR =
  `The package 'react-native-send-direct-sms' doesn't seem to be linked. Make sure: \n\n` +
  Platform.select({ ios: "- You have run 'pod install'\n", default: '' }) +
  '- You rebuilt the app after installing the package\n' +
  '- You are not using Expo Go\n';

const SendSms = NativeModules.SendDirectSms
  ? NativeModules.SendDirectSms
  : new Proxy(
      {},
      {
        get() {
          throw new Error(LINKING_ERROR);
        },
      }
    );

// Type definitions
export interface SmsResult {
  status: 'pending' | 'sent' | 'failed';
  message: string;
  phoneNumber?: string;
  error?: string;
}

export interface SimCard {
  subscriptionId: number;
  carrierName: string;
  displayName: string;
  slotIndex: number;
  number: string;
  countryIso: string;
  mcc: number;
  mnc: number;
  simOperatorName?: string;
  simOperator?: string;
  phoneNumber?: string;
  simState?: number;
  isNetworkRoaming?: boolean;
  available?: boolean;
}

export interface SimCardsResult {
  simCards: SimCard[];
  count: number;
}

/**
 * Send SMS with success/failure callbacks
 * @param mobileNumber - Phone number to send SMS to
 * @param bodySMS - Message body
 * @returns Promise with SMS result including status (pending/sent/failed)
 */
const SendDirectSms = async (mobileNumber: string, bodySMS: string): Promise<SmsResult> => {
  if (Platform.OS !== 'android') {
    throw new Error('SendDirectSms is only supported on Android');
  }

  if (!mobileNumber) {
    throw new Error('Invalid mobile number');
  }

  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('SMS permission denied');
    }

    const result = await SendSms.sendDirectSms(mobileNumber, bodySMS);
    // Native module returns { status: "sent" | "failed", message, phoneNumber?, error? }
    // We return the result as-is so caller can check the status
    return result;
  } catch (error: any) {
    // Only throw if it's a real exception (permission denied, etc.)
    // If native module returns status: "failed", it resolves with that status, not throws
    throw new Error(error?.message || 'Failed to send SMS');
  }
};

/**
 * Send SMS to a specific SIM card
 * @param mobileNumber - Phone number to send SMS to
 * @param bodySMS - Message body
 * @param subscriptionId - SIM card subscription ID
 * @returns Promise with SMS result
 */
const SendDirectSmsToSim = async (
  mobileNumber: string,
  bodySMS: string,
  subscriptionId: number
): Promise<SmsResult> => {
  if (Platform.OS !== 'android') {
    throw new Error('SendDirectSmsToSim is only supported on Android');
  }

  if (!mobileNumber) {
    throw new Error('Invalid mobile number');
  }

  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('SMS permission denied');
    }

    const result = await SendSms.sendDirectSmsToSim(mobileNumber, bodySMS, subscriptionId);
    // Native module returns { status: "sent" | "failed", message, phoneNumber?, error? }
    // We return the result as-is so caller can check the status
    return result;
  } catch (error: any) {
    // Only throw if it's a real exception (permission denied, etc.)
    // If native module returns status: "failed", it resolves with that status, not throws
    throw new Error(error?.message || 'Failed to send SMS');
  }
};

/**
 * Get all available SIM cards
 * @returns Promise with array of SIM cards
 */
const GetAvailableSimCards = async (): Promise<SimCardsResult> => {
  if (Platform.OS !== 'android') {
    throw new Error('GetAvailableSimCards is only supported on Android');
  }

  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('READ_PHONE_STATE permission denied');
    }

    return await SendSms.getAvailableSimCards();
  } catch (error: any) {
    throw new Error(error?.message || 'Failed to get SIM cards');
  }
};

/**
 * Get default SIM card information
 * @returns Promise with default SIM card info
 */
const GetDefaultSimCard = async (): Promise<SimCard> => {
  if (Platform.OS !== 'android') {
    throw new Error('GetDefaultSimCard is only supported on Android');
  }

  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('READ_PHONE_STATE permission denied');
    }

    return await SendSms.getDefaultSimCard();
  } catch (error: any) {
    throw new Error(error?.message || 'Failed to get default SIM card');
  }
};

/**
 * Get information about a specific SIM card
 * @param subscriptionId - SIM card subscription ID
 * @returns Promise with SIM card info
 */
const GetSimCardInfo = async (subscriptionId: number): Promise<SimCard> => {
  if (Platform.OS !== 'android') {
    throw new Error('GetSimCardInfo is only supported on Android');
  }

  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('READ_PHONE_STATE permission denied');
    }

    return await SendSms.getSimCardInfo(subscriptionId);
  } catch (error: any) {
    throw new Error(error?.message || 'Failed to get SIM card info');
  }
};

export {
  SendDirectSms,
  SendDirectSmsToSim,
  GetAvailableSimCards,
  GetDefaultSimCard,
  GetSimCardInfo,
};
