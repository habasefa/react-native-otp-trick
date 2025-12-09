import * as React from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { OTPQueueService } from '../services/otpQueueService';
import { MockApiService } from '../services/api';
import { StorageService } from '../services/storage';
import type { OTPQueueItem, OTPStatus } from '../types/otp';
import { Colors } from '../Colors';
import { SendDirectSms } from 'react-native-send-direct-sms';
import { Alert } from 'react-native';

const theme = Colors.light;

export default function OTPQueueScreen() {
  const [queue, setQueue] = React.useState<OTPQueueItem[]>([]);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isPolling, setIsPolling] = React.useState(false);

  React.useEffect(() => {
    // Subscribe to queue updates
    const unsubscribe = OTPQueueService.subscribe((updatedQueue) => {
      setQueue(updatedQueue);
    });

    // Generate initial mock data
    MockApiService.generateMockRequests(3);

    // Start polling
    OTPQueueService.startPolling().then(() => {
      setIsPolling(true);
    });

    return () => {
      unsubscribe();
      OTPQueueService.stopPolling();
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await OTPQueueService.triggerProcessing();
    setTimeout(() => setIsRefreshing(false), 1000);
  };

  const handleReset = async () => {
    Alert.alert(
      'Reset Local Cache',
      'This will clear all local OTP queue data. Continue?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await StorageService.clearAllStorage();
              // Reload the queue (it will be empty now)
              const emptyQueue = await StorageService.getOTPQueue();
              setQueue(emptyQueue);
              Alert.alert('Success', 'Local cache cleared successfully');
            } catch (error) {
              console.error('Error clearing cache:', error);
              Alert.alert('Error', 'Failed to clear local cache');
            }
          },
        },
      ]
    );
  };

  const handleRetry = async (item: OTPQueueItem) => {
    await OTPQueueService.retryOTP(item.id);
  };

  const handleTestSMS = async () => {
    // Use Android format (without + prefix)
    const testNumber = '251991150331';
    const testMessage = 'Test SMS from OTP Service App';
    
    try {
      console.log(`[TEST] Sending test SMS to ${testNumber} (Android format)`);
      console.log(`[TEST] Platform: ${Platform.OS}`);
      const result = await SendDirectSms(testNumber, testMessage);
      console.log(`[TEST] SMS result:`, result);
      Alert.alert(
        'SMS Sent', 
        `Test SMS sent to +${testNumber}\n\n` +
        `Platform: ${Platform.OS}\n` +
        `Result: ${result}\n\n` +
        `Note: If you don't receive the SMS, check:\n` +
        `• Are you using a real device? (Emulators can't send SMS)\n` +
        `• Check your phone's SMS app\n` +
        `• Verify carrier allows SMS sending`
      );
    } catch (error: any) {
      console.error(`[TEST] SMS error:`, error);
      Alert.alert('Error', `Failed to send test SMS:\n${error?.message || error}`);
    }
  };

  const getStatusColor = (status: OTPStatus): string => {
    switch (status) {
      case 'pending':
        return theme.warning;
      case 'sending':
        return theme.info;
      case 'sent':
        return theme.success;
      case 'failed':
        return theme.alert;
      default:
        return theme.secondary;
    }
  };

  const getStatusIcon = (status: OTPStatus): string => {
    switch (status) {
      case 'pending':
        return '⏳';
      case 'sending':
        return '🔄';
      case 'sent':
        return '✅';
      case 'failed':
        return '❌';
      default:
        return '•';
    }
  };

  const formatDate = (dateString?: string): string => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleTimeString();
  };

  const renderOTPItem = ({ item }: { item: OTPQueueItem }) => {
    const statusColor = getStatusColor(item.status);
    const statusIcon = getStatusIcon(item.status);

    return (
      <View style={[styles.otpCard, { backgroundColor: theme.card }]}>
        <View style={styles.otpHeader}>
          <View style={styles.otpHeaderLeft}>
            <Text style={[styles.statusBadge, { backgroundColor: statusColor }]}>
              {statusIcon} {item.status.toUpperCase()}
            </Text>
            {item.purpose ? (
              <Text style={[styles.purposeText, { color: theme.info }]}>
                {item.purpose}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.otpCode, { color: theme.text }]}>
            {item.otp}
          </Text>
        </View>

        <View style={styles.otpBody}>
          <View style={styles.phoneRow}>
            <Text style={[styles.label, { color: theme.info }]}>Phone:</Text>
            <Text style={[styles.phoneNumber, { color: theme.text }]}>
              {item.phone_number}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <Text style={[styles.metaText, { color: theme.info }]}>
              Created: {formatDate(item.created_at)}
            </Text>
            {item.sent_at ? (
              <Text style={[styles.metaText, { color: theme.success }]}>
                Sent: {formatDate(item.sent_at)}
              </Text>
            ) : null}
            {item.failed_at ? (
              <Text style={[styles.metaText, { color: theme.alert }]}>
                Failed: {formatDate(item.failed_at)}
              </Text>
            ) : null}
          </View>

          {item.error_message ? (
            <View style={[styles.errorContainer, { backgroundColor: theme.alert + '20' }]}>
              <Text style={[styles.errorText, { color: theme.alert }]}>
                {item.error_message}
              </Text>
            </View>
          ) : null}

          {item.retry_count && item.retry_count > 0 ? (
            <Text style={[styles.retryText, { color: theme.warning }]}>
              Retries: {item.retry_count}
            </Text>
          ) : null}
        </View>

        {item.status === 'failed' && (
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: theme.buttonPrimary }]}
            onPress={() => handleRetry(item)}
            activeOpacity={0.8}
          >
            <Text style={[styles.retryButtonText, { color: theme.buttonPrimaryText }]}>
              Retry
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const pendingCount = queue.filter(item => item.status === 'pending').length;
  const sendingCount = queue.filter(item => item.status === 'sending').length;
  const sentCount = queue.filter(item => item.status === 'sent').length;
  const failedCount = queue.filter(item => item.status === 'failed').length;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerLeft}>
            <Text style={[styles.title, { color: theme.text }]}>OTP Queue</Text>
            <Text style={[styles.subtitle, { color: theme.info }]}>
              {isPolling ? '🟢 Polling active' : '🔴 Polling stopped'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.resetButton, { backgroundColor: theme.alert }]}
            onPress={handleReset}
            activeOpacity={0.8}
          >
            <Text style={[styles.resetButtonText, { color: '#fff' }]}>
              🔄 Reset
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[styles.testButton, { backgroundColor: theme.buttonPrimary }]}
          onPress={handleTestSMS}
          activeOpacity={0.8}
        >
          <Text style={[styles.testButtonText, { color: theme.buttonPrimaryText }]}>
            📱 Test SMS
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statsContainer}>
        <View style={[styles.statCard, { backgroundColor: theme.warning + '20' }]}>
          <Text style={[styles.statNumber, { color: theme.warning }]}>
            {pendingCount}
          </Text>
          <Text style={[styles.statLabel, { color: theme.text }]}>Pending</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.info + '20' }]}>
          <Text style={[styles.statNumber, { color: theme.info }]}>
            {sendingCount}
          </Text>
          <Text style={[styles.statLabel, { color: theme.text }]}>Sending</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.success + '20' }]}>
          <Text style={[styles.statNumber, { color: theme.success }]}>
            {sentCount}
          </Text>
          <Text style={[styles.statLabel, { color: theme.text }]}>Sent</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.alert + '20' }]}>
          <Text style={[styles.statNumber, { color: theme.alert }]}>
            {failedCount}
          </Text>
          <Text style={[styles.statLabel, { color: theme.text }]}>Failed</Text>
        </View>
      </View>

      <FlatList
        data={queue}
        renderItem={renderOTPItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.buttonPrimary}
            colors={[theme.buttonPrimary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: theme.info }]}>
              No OTP requests in queue
            </Text>
            <Text style={[styles.emptySubtext, { color: theme.placeholder }]}>
              Pull to refresh or wait for new requests
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 16,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  resetButton: {
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginLeft: 12,
  },
  resetButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  testButton: {
    marginTop: 12,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignSelf: 'center',
  },
  testButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  statCard: {
    flex: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  otpCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  otpHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  otpHeaderLeft: {
    flex: 1,
  },
  statusBadge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 4,
    alignSelf: 'flex-start',
    color: '#fff',
  },
  purposeText: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  otpCode: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 4,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  otpBody: {
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingTop: 12,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginRight: 8,
  },
  phoneNumber: {
    fontSize: 15,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  metaText: {
    fontSize: 11,
    fontWeight: '500',
    marginRight: 12,
    marginBottom: 4,
  },
  errorContainer: {
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  retryText: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 4,
  },
  retryButton: {
    marginTop: 12,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    textAlign: 'center',
  },
});

