import AsyncStorage from '@react-native-async-storage/async-storage';
import { OTPQueueItem } from '../types/otp';

const OTP_QUEUE_KEY = '@otp_queue';

export class StorageService {
  /**
   * Get all OTP items from storage
   */
  static async getOTPQueue(): Promise<OTPQueueItem[]> {
    try {
      const data = await AsyncStorage.getItem(OTP_QUEUE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error('Error reading OTP queue from storage:', error);
      return [];
    }
  }

  /**
   * Save OTP queue to storage
   */
  static async saveOTPQueue(queue: OTPQueueItem[]): Promise<void> {
    try {
      await AsyncStorage.setItem(OTP_QUEUE_KEY, JSON.stringify(queue));
    } catch (error) {
      console.error('Error saving OTP queue to storage:', error);
      throw error;
    }
  }

  /**
   * Add or update OTP items idempotently (no duplicates)
   */
  static async upsertOTPItems(newItems: OTPQueueItem[]): Promise<void> {
    try {
      const existingQueue = await this.getOTPQueue();
      const existingIds = new Set(existingQueue.map(item => item.id));
      
      // Add new items that don't exist
      const itemsToAdd = newItems.filter(item => !existingIds.has(item.id));
      
      // Update existing items (merge with existing data, preserving status if already sent or sending)
      const updatedQueue = existingQueue.map(existingItem => {
        const newItem = newItems.find(item => item.id === existingItem.id);
        if (newItem) {
          // Don't overwrite if already sent or currently sending
          if (existingItem.status === 'sent' || existingItem.status === 'sending') {
            return existingItem;
          }
          return { ...existingItem, ...newItem, status: existingItem.status || newItem.status };
        }
        return existingItem;
      });
      
      const finalQueue = [...updatedQueue, ...itemsToAdd];
      await this.saveOTPQueue(finalQueue);
    } catch (error) {
      console.error('Error upserting OTP items:', error);
      throw error;
    }
  }

  /**
   * Update a single OTP item
   */
  static async updateOTPItem(id: string, updates: Partial<OTPQueueItem>): Promise<void> {
    try {
      const queue = await this.getOTPQueue();
      const index = queue.findIndex(item => item.id === id);
      
      if (index !== -1) {
        queue[index] = { ...queue[index], ...updates };
        await this.saveOTPQueue(queue);
      }
    } catch (error) {
      console.error('Error updating OTP item:', error);
      throw error;
    }
  }

  /**
   * Clear all OTP items (for testing/debugging)
   */
  static async clearOTPQueue(): Promise<void> {
    try {
      await AsyncStorage.removeItem(OTP_QUEUE_KEY);
    } catch (error) {
      console.error('Error clearing OTP queue:', error);
      throw error;
    }
  }

  /**
   * Clear all local storage (OTP queue and device ID)
   * This will reset the app to a fresh state
   */
  static async clearAllStorage(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([OTP_QUEUE_KEY]);
      console.log('[Storage] All local storage cleared');
    } catch (error) {
      console.error('Error clearing all storage:', error);
      throw error;
    }
  }
}

