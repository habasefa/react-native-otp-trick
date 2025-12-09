import { StatusBar } from "expo-status-bar";
import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  RefreshControl,
  PermissionsAndroid,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Linking,
  ScrollView,
} from "react-native";
import useTheme from "@/hooks/useTheme";
import client from "@/services/api";
import { SendDirectSms, SendDirectSmsToSim, GetDefaultSimCard, GetAvailableSimCards, type SimCard } from "../../../src/index";

// Local status values managed by the app
type OTPStatus = "pending" | "sending" | "sent" | "failed";

// Local OTP item with retry tracking
type OTPItem = {
  id: string;
  phone_number: string;
  otp: string;
  purpose?: string | null;
  status: OTPStatus; // Local status, independent of server
  retryCount: number; // Number of failed attempts
  created_at: string; // ISO datetime string
  expires_at?: string | null; // ISO datetime string
  simFromPhoneNumber?: string | null; // Phone number of SIM used to send
};

const POLL_INTERVAL = 5000;

type FilterTab = "all" | "pending" | "sending" | "sent" | "failed";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const IndexScreen: React.FC = () => {
  const theme = useTheme();
  const [queue, setQueue] = useState<OTPItem[]>([]);
  const queueRef = useRef<OTPItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const isSendingRef = useRef(false);
  const [defaultSim, setDefaultSim] = useState<SimCard | null>(null);
  const [simCards, setSimCards] = useState<SimCard[]>([]);
  const [isLoadingSim, setIsLoadingSim] = useState(false);
  const [selectedSimId, setSelectedSimId] = useState<number | null>(null);

  const checkSmsPermission = async () => {
    if (Platform.OS !== "android") return true;
    try {
      const checkResult = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.SEND_SMS
      );
      return checkResult;
    } catch (error) {
      console.error("[Permission] Error checking SMS permission:", error);
      return false;
    }
  };

  const requestSmsPermission = async () => {
    if (Platform.OS !== "android") return true;

    const hasPermission = await checkSmsPermission();
    if (hasPermission) {
      return true;
    }

    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.SEND_SMS,
        {
          title: "SMS Permission",
          message: "This app needs permission to send SMS messages.",
          buttonNeutral: "Ask Me Later",
          buttonNegative: "Cancel",
          buttonPositive: "OK",
        }
      );

      if (granted === PermissionsAndroid.RESULTS.GRANTED) {
        return true;
      }

      if (granted === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        Alert.alert(
          "Permission Required",
          "SMS permission is required to send messages. Please enable it in app settings.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Open Settings",
              onPress: () => {
                if (Platform.OS === "android") {
                  Linking.openSettings();
                }
              },
            },
          ]
        );
      }

      return false;
    } catch (error) {
      console.error("[Permission] Error requesting SMS permission:", error);
      return false;
    }
  };

  const fetchSimInfo = useCallback(async () => {
    if (Platform.OS !== "android") return;
    
    setIsLoadingSim(true);
    try {
      const [defaultSimData, simCardsData] = await Promise.all([
        GetDefaultSimCard().catch(() => null),
        GetAvailableSimCards().catch(() => ({ simCards: [], count: 0 })),
      ]);
      
      if (defaultSimData && defaultSimData.available) {
        setDefaultSim(defaultSimData);
        // Set default SIM as selected initially if no selection exists
        if (selectedSimId === null) {
          setSelectedSimId(defaultSimData.subscriptionId);
        }
      } else {
        setDefaultSim(null);
      }
      
      if (simCardsData && simCardsData.simCards) {
        setSimCards(simCardsData.simCards);
        // Set first SIM as selected if no selection exists and no default SIM
        if (selectedSimId === null && simCardsData.simCards.length > 0) {
          setSelectedSimId(simCardsData.simCards[0].subscriptionId);
        }
      }
    } catch (error: any) {
      console.error("[SIM Info] Failed to fetch SIM info:", error?.message);
      setDefaultSim(null);
      setSimCards([]);
    } finally {
      setIsLoadingSim(false);
    }
  }, []);

  // Fetch OTP queue - matches backend SMSRequestListResponse structure
  // STRICT RULE: Server should NEVER update any local OTP from the queue
  // Only add NEW items to the END of the queue
  const fetchQueue = useCallback(async () => {
    try {
      const res = await client.get("/sms/requests", {
        params: { page: 1, page_size: 100 }, // Get more to find all new items
      });
      
      // Backend returns: { requests: [...], total, page, page_size, has_more }
      const responseData = res.data;
      
      // Log response if it's not empty
      if (responseData && responseData.requests && responseData.requests.length > 0) {
        console.log("[OTP Queue] Response:", JSON.stringify(responseData, null, 2));
      }
      
      const serverRequests = responseData?.requests ?? [];
      
      // STRICT RULE: Never update existing items, only add NEW ones to the END
      setQueue((prevQueue) => {
        const existingIds = new Set(prevQueue.map((item) => item.id));
        const newItems: OTPItem[] = [];
        
        // Find only NEW items from server (not in local queue)
        for (const serverItem of serverRequests) {
          if (!existingIds.has(serverItem.id)) {
            // New item: add to END of queue as "pending" with retryCount: 0
            newItems.push({
              ...serverItem,
              status: "pending" as OTPStatus,
              retryCount: 0,
            });
          }
          // If item exists locally, IGNORE server data completely
        }
        
        // Add new items to the END of the queue
        const updatedQueue = [...prevQueue, ...newItems];
        queueRef.current = updatedQueue; // Keep ref in sync
        
        if (newItems.length > 0) {
          console.log(`[OTP Queue] Added ${newItems.length} new item(s) to END of queue`);
        }
        
        return updatedQueue;
      });
    } catch (error: any) {
      console.error("Failed to fetch OTP queue", error?.message);
      // On error, keep existing queue to preserve local state
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Update item status in queue
  const updateItemStatus = (id: string, updates: Partial<OTPItem>) => {
    setQueue((prevQueue) => {
      const updatedQueue = prevQueue.map((item) => 
        item.id === id ? { ...item, ...updates } : item
      );
      queueRef.current = updatedQueue; // Keep ref in sync immediately
      console.log(`[OTP Queue] Updated item ${id} status to: ${updates.status || 'unchanged'}`);
      return updatedQueue;
    });
  };

  // Send OTP message with retry logic
  // STRICT RULE: Process one at a time, 2 sec timeout between each
  // If success within 2 sec, update. If fail, retry 3 times with 2 sec intervals
  const sendOtpMessage = async (item: OTPItem, attemptNumber: number = 1): Promise<boolean> => {
    // Update status to "sending" when processing
    updateItemStatus(item.id, { status: "sending" });

    const hasPermission = await requestSmsPermission();
    if (!hasPermission) {
      // Permission denied - increment retry or mark as failed
      const latestItem = queueRef.current.find((q) => q.id === item.id) || item;
      const newRetryCount = latestItem.retryCount + 1;
      if (newRetryCount >= 3) {
        updateItemStatus(item.id, { status: "failed", retryCount: newRetryCount });
        return false;
      } else {
        updateItemStatus(item.id, { status: "pending", retryCount: newRetryCount });
        throw new Error("SMS permission denied");
      }
    }

    let formatted = item.phone_number.trim();
    if (formatted.startsWith("+")) {
      formatted = formatted.substring(1);
    }
    
    // Create a polished, professional OTP message
    const getMessage = (otp: string, purpose?: string | null) => {
      const purposeText = purpose === "forgot_password" 
        ? "to reset your password" 
        : "for verification";
      
      return `Prepx: Your verification code is ${otp}. Use it ${purposeText}. This code expires in 10 minutes. Do not share it with anyone.`;
    };
    
    const message = getMessage(item.otp, item.purpose);

    try {
      // Get SIM phone number for tracking
      let simPhoneNumber: string | null = null;
      
      if (selectedSimId !== null) {
        const selectedSim = simCards.find(sim => sim.subscriptionId === selectedSimId);
        if (selectedSim) {
          simPhoneNumber = selectedSim.phoneNumber || selectedSim.number || null;
        }
      } else if (defaultSim && defaultSim.available) {
        simPhoneNumber = defaultSim.phoneNumber || defaultSim.number || null;
      }
      
      // Try to send SMS with 5 second timeout per attempt
      // If success within 5 sec, update. If timeout, leave in "sending" and move to next
      // If failure (not timeout), retry up to 3 times
      const sendPromise = selectedSimId !== null
        ? SendDirectSmsToSim(formatted, message, selectedSimId)
        : SendDirectSms(formatted, message);
      
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("TIMEOUT")), 5000); // 5 second timeout
      });
      
      // Race between send and timeout - if send completes within 5 sec, use result
      const smsResult = await Promise.race([sendPromise, timeoutPromise]);
      
      // Check the result status - native module returns status: "sent" or "failed"
      if (smsResult.status === "failed") {
        throw new Error(smsResult.error || smsResult.message || "SMS sending failed");
      }
      
      // Success within 5 seconds: update to "sent"
      updateItemStatus(item.id, { status: "sent", simFromPhoneNumber: simPhoneNumber });
      console.log(`[OTP] ✅ Status updated to "sent" for item ${item.id} (attempt ${attemptNumber})`);
      
      // Confirm to server after successful send
      try {
        await client.post("/sms/requests/confirm", { id: item.id });
        console.log(`[OTP] ✅ Confirmed to server for item ${item.id}`);
      } catch (err: any) {
        console.warn("Failed to confirm OTP to server", err?.message);
        // Don't throw - SMS was sent, confirmation failure is non-critical
      }
      
      return true; // Success
    } catch (error: any) {
      // Check if it's a timeout
      if (error?.message === "TIMEOUT") {
        // Timeout: leave in "sending" state and move to next item (don't retry)
        console.log(`[OTP Queue] Timeout for item ${item.id} - leaving in "sending" state`);
        // Keep status as "sending" - don't change it
        return false; // Return false to indicate not completed, but don't retry
      }
      
      // Actual failure (not timeout): retry logic
      console.error(`[OTP Queue] Failed to send SMS (attempt ${attemptNumber}/3)`, item.id, error?.message);
      
      // If this is not the last attempt (3rd), retry after 2 seconds
      if (attemptNumber < 3) {
        const latestItem = queueRef.current.find((q) => q.id === item.id) || item;
        const newRetryCount = latestItem.retryCount + 1;
        updateItemStatus(item.id, { status: "pending", retryCount: newRetryCount });
        
        // Wait 2 seconds before retry
        await sleep(2000);
        
        // Retry
        return await sendOtpMessage(item, attemptNumber + 1);
      } else {
        // After 3 attempts, mark as failed
        const latestItem = queueRef.current.find((q) => q.id === item.id) || item;
        const newRetryCount = latestItem.retryCount + 1;
        updateItemStatus(item.id, { status: "failed", retryCount: newRetryCount });
        return false; // Failed after all retries
      }
    }
  };

  // Auto-send pending OTPs
  // STRICT RULE: Process one at a time, 2 second timeout between each
  useEffect(() => {
    const autoSendPending = async () => {
      if (isSendingRef.current) return;
      
      // Only process "pending" items (not "sending" or "failed")
      const pendingItems = queue.filter((q) => q.status === "pending");
      if (pendingItems.length === 0) return;

      isSendingRef.current = true;
      
      try {
        // Process queue one at a time with 2 second timeout between each
        for (const item of pendingItems) {
          try {
            await sendOtpMessage(item, 1);
            // Wait 2 seconds before processing next item
            await sleep(2000);
          } catch (err: any) {
            // Error handling is done inside sendOtpMessage (retry logic)
            console.error("[OTP Queue] Failed to send", item.id, err?.message);
            // Wait 2 seconds before processing next item even on error
            await sleep(2000);
          }
        }
      } finally {
        isSendingRef.current = false;
      }
    };

    if (!isLoading && queue.length > 0) {
      autoSendPending();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, isLoading]);

  // Keep ref in sync with queue state
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    fetchQueue();
    fetchSimInfo();
    const interval = setInterval(fetchQueue, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchQueue, fetchSimInfo]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchQueue();
  };

  const stats = useMemo(() => {
    const pending = queue.filter((q) => q.status === "pending").length;
    const sending = queue.filter((q) => q.status === "sending").length;
    const sent = queue.filter((q) => q.status === "sent").length;
    const failed = queue.filter((q) => q.status === "failed").length;
    return { pending, sending, sent, failed };
  }, [queue]);

  // Filter and sort queue based on active tab
  const filteredAndSortedQueue = useMemo(() => {
    let filtered = queue;
    
    // Filter by status
    if (activeFilter !== "all") {
      filtered = queue.filter((q) => q.status === activeFilter);
    }
    
    // Sort by created_at (newest first)
    return [...filtered].sort((a, b) => {
      const dateA = new Date(a.created_at).getTime();
      const dateB = new Date(b.created_at).getTime();
      return dateB - dateA; // Descending order (newest first)
    });
  }, [queue, activeFilter]);

  const formatTime = (value?: string) =>
    value ? new Date(value).toLocaleTimeString() : "";

  const renderOtpItem = ({ item }: { item: OTPItem }) => {
    const statusColor =
      item.status === "sent"
        ? theme.colors.success
        : item.status === "sending"
        ? theme.colors.info
        : item.status === "failed"
        ? theme.colors.alert
        : theme.colors.warning; // pending

    return (
      <View
        style={[
          styles.otpCard,
          {
            backgroundColor: theme.colors.card,
          },
        ]}
      >
        <View style={styles.otpHeader}>
          <Text style={[styles.statusBadge, { backgroundColor: statusColor }]}>
            {item.status.toUpperCase()}
          </Text>
          <Text style={[styles.otpCode, { color: theme.colors.text }]}>
            {item.otp}
          </Text>
        </View>
        <View style={styles.otpBody}>
          <Text style={[styles.label, { color: theme.colors.info }]}>Phone</Text>
          <Text style={[styles.value, { color: theme.colors.text }]}>
            {item.phone_number}
          </Text>
          {item.purpose ? (
            <Text style={[styles.meta, { color: theme.colors.info }]}>
              {item.purpose}
            </Text>
          ) : null}
          <View style={styles.metaRow}>
            {item.created_at ? (
              <Text style={[styles.meta, { color: theme.colors.info }]}>
                Created: {formatTime(item.created_at)}
              </Text>
            ) : null}
            {item.expires_at ? (
              <Text style={[styles.meta, { color: theme.colors.info }]}>
                Expires: {formatTime(item.expires_at)}
              </Text>
            ) : null}
            {item.retryCount > 0 ? (
              <Text style={[styles.meta, { color: theme.colors.warning }]}>
                Retries: {item.retryCount}/3
              </Text>
            ) : null}
            {item.status === "failed" ? (
              <Text style={[styles.meta, { color: theme.colors.alert }]}>
                Failed after 3 attempts
              </Text>
            ) : null}
            {item.simFromPhoneNumber && item.status === "sent" ? (
              <Text style={[styles.meta, { color: theme.colors.primary }]}>
                SIM (from): {item.simFromPhoneNumber}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const renderQueue = () => {
    if (isLoading) {
      return (
        <View style={[styles.centerContent]}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={[styles.loadingText, { color: theme.colors.text }]}>
            Loading queue...
          </Text>
        </View>
      );
    }

    return (
      <FlatList
        data={filteredAndSortedQueue}
        renderItem={renderOtpItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: theme.colors.info }]}>
              {activeFilter === "all" 
                ? "No OTP requests yet"
                : `No ${activeFilter} requests`}
            </Text>
            <Text
              style={[
                styles.emptySubText,
                { color: theme.colors.placeholder },
              ]}
            >
              Pull to refresh or wait for new requests
            </Text>
          </View>
        }
      />
    );
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background, paddingHorizontal: 16 },
      ]}
    >
      <StatusBar style="auto" />

      {/* Hero */}
      <View
        style={[
          styles.hero,
          {
            backgroundColor: theme.colors.card,
          },
        ]}
      >
        <View style={styles.heroTop}>

          <Text style={[styles.heroTitle, { color: theme.colors.text }]}>
            OTP Queue
          </Text>
          <Text style={[styles.heroSubtitle, { color: theme.colors.info }]}>
            Monitor queued OTP messages at a glance. Pending OTPs are sent automatically.
          </Text>
        </View>
      </View>

      {/* SIM Info Card */}
      {Platform.OS === "android" && (
        <View
          style={[
            styles.simCard,
            {
              backgroundColor: theme.colors.card,
            },
          ]}
        >
          {isLoadingSim ? (
            <View style={styles.simCardContent}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.simCardText, { color: theme.colors.info }]}>
                Loading SIM info...
              </Text>
            </View>
          ) : simCards.length > 0 ? (
            <View style={styles.simCardContent}>
              <View style={styles.simCardHeader}>
                <Text style={[styles.simCardSectionTitle, { color: theme.colors.text }]}>
                  SIM Cards ({simCards.length})
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.simCardRow}
              >
                {simCards.map((sim) => {
                  const isDefault = defaultSim && defaultSim.subscriptionId === sim.subscriptionId;
                  const isSelected = selectedSimId === sim.subscriptionId;
                  return (
                    <TouchableOpacity
                      key={sim.subscriptionId}
                      onPress={() => {
                        setSelectedSimId(sim.subscriptionId);
                        console.log(`[SIM Info] Selected SIM: ${sim.carrierName || sim.displayName} (ID: ${sim.subscriptionId})`);
                      }}
                      activeOpacity={0.7}
                      style={[
                        styles.simCardItem,
                        {
                          backgroundColor: theme.colors.background,
                          borderColor: isSelected 
                            ? theme.colors.primary
                            : theme.colors.border,
                          borderWidth: isSelected ? 2 : StyleSheet.hairlineWidth,
                        },
                      ]}
                    >
                      <View style={styles.simCardItemHeader}>
                        <View style={[styles.simIcon, { backgroundColor: theme.colors.primary + "20" }]}>
                          <Text style={[styles.simIconText, { color: theme.colors.primary }]}>
                            {sim.slotIndex + 1}
                          </Text>
                        </View>
                        <View style={styles.simCardItemInfo}>
                          <View style={styles.simCardItemTitleRow}>
                            <Text style={[styles.simCardItemTitle, { color: theme.colors.text }]}>
                              {sim.carrierName || sim.displayName || sim.simOperatorName || "Unknown Carrier"}
                            </Text>
                            {isSelected && (
                              <View style={[styles.defaultBadge, { backgroundColor: theme.colors.primary }]}>
                                <Text style={[styles.defaultBadgeText, { color: "#fff" }]}>
                                  SELECTED
                                </Text>
                              </View>
                            )}
                            {isDefault && !isSelected && (
                              <View style={[styles.defaultBadge, { backgroundColor: theme.colors.primary }]}>
                                <Text style={[styles.defaultBadgeText, { color: "#fff" }]}>
                                  DEFAULT
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text style={[styles.simCardItemSubtitle, { color: theme.colors.info }]}>
                            {sim.phoneNumber || sim.number || "No phone number"}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.simCardItemDetails}>
                        <View style={styles.simCardItemDetailRow}>
                          <View style={styles.simCardItemDetailItem}>
                            <Text style={[styles.simCardItemDetailLabel, { color: theme.colors.info }]}>
                              Slot
                            </Text>
                            <Text style={[styles.simCardItemDetailValue, { color: theme.colors.text }]}>
                              {sim.slotIndex + 1}
                            </Text>
                          </View>
                          {sim.countryIso && (
                            <View style={styles.simCardItemDetailItem}>
                              <Text style={[styles.simCardItemDetailLabel, { color: theme.colors.info }]}>
                                Country
                              </Text>
                              <Text style={[styles.simCardItemDetailValue, { color: theme.colors.text }]}>
                                {sim.countryIso.toUpperCase()}
                              </Text>
                            </View>
                          )}
                          {sim.mcc && sim.mnc && (
                            <View style={styles.simCardItemDetailItem}>
                              <Text style={[styles.simCardItemDetailLabel, { color: theme.colors.info }]}>
                                MCC/MNC
                              </Text>
                              <Text style={[styles.simCardItemDetailValue, { color: theme.colors.text }]}>
                                {sim.mcc}/{sim.mnc}
                              </Text>
                            </View>
                          )}
                        </View>
                        {sim.simOperator && (
                          <View style={styles.simCardItemDetailRow}>
                            <Text style={[styles.simCardItemDetailMeta, { color: theme.colors.placeholder }]}>
                              Operator: {sim.simOperator} | ID: {sim.subscriptionId}
                            </Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : (
            <View style={styles.simCardContent}>
              <Text style={[styles.simCardText, { color: theme.colors.placeholder }]}>
                No SIM card information available
              </Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.content}>
          {/* Filter Tabs */}
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            style={styles.tabsScrollView}
            contentContainerStyle={styles.tabsContainer}
          >
            {[
              {
                key: "all" as FilterTab,
                label: "All",
                value: queue.length,
              },
              {
                key: "pending" as FilterTab,
                label: "Pending",
                value: stats.pending,
              },
              {
                key: "sending" as FilterTab,
                label: "Sending",
                value: stats.sending,
              },
              {
                key: "sent" as FilterTab,
                label: "Sent",
                value: stats.sent,
              },
              {
                key: "failed" as FilterTab,
                label: "Failed",
                value: stats.failed,
              },
            ].map((tab) => {
              const isActive = activeFilter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => setActiveFilter(tab.key)}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: isActive 
                        ? theme.colors.primary
                        : theme.colors.card,
                      borderColor: theme.colors.border,
                      borderWidth: isActive ? 0 : StyleSheet.hairlineWidth,
                    },
                    isActive && styles.tabActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      {
                        color: isActive ? "#fff" : theme.colors.text,
                      },
                      isActive && styles.tabLabelActive,
                    ]}
                  >
                    {tab.label}
                    {tab.value > 0 && ` (${tab.value})`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {renderQueue()}
        </View>
    </View>
  );
};

export default IndexScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: Platform.OS === "ios" ? 48 : 24,
    paddingBottom: 8,
  },
  hero: {
    borderRadius: 16,
    marginTop: 12,
    marginBottom: 16,
  },
  heroTop: {
    marginTop: 24,
    gap: 8,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#000000",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  heroStats: {
    flexDirection: "row",
    gap: 12,
    marginTop: 14,
  },
  heroStatCard: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "flex-start",
  },
  heroStatValue: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 4,
  },
  heroStatLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  content: {
    flex: 1,
  },
  tabsScrollView: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabsContainer: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginBottom: 8,
    alignItems: "center",
    paddingVertical: 0,
  },
  tab: {
    paddingVertical: 7,
    paddingHorizontal: 20,
    borderRadius: 999,
    marginRight: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    transform: [{ scale: 1.02 }],
  },
  tabLabel: {
    fontSize: 15,
    fontWeight: "500",
    lineHeight: 20,
  },
  tabLabelActive: {
    fontWeight: "700",
  },
  listContent: {
    paddingVertical: 12,
    paddingBottom: 120,
  },
  otpCard: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  otpHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  statusBadge: {
    color: "#fff",
    fontWeight: "700",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    fontSize: 11,
  },
  otpCode: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 3,
  },
  otpBody: {
    gap: 6,
    marginTop: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
  },
  value: {
    fontSize: 15,
    fontWeight: "600",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  meta: {
    fontSize: 11,
    fontWeight: "600",
  },
  errorBox: {
    borderRadius: 8,
    padding: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: "600",
  },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 15,
  },
  empty: {
    alignItems: "center",
    padding: 24,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  emptySubText: {
    fontSize: 14,
    textAlign: "center",
  },
  simCard: {
    borderRadius: 14,
    // padding: 14,
    marginBottom: 12,
  },
  simCardContent: {
    gap: 12,
  },
  simCardHeader: {
    marginBottom: 8,
  },
  simCardSectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  simCardRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 4,
  },
  simCardItem: {
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    width: 260,
  },
  simCardItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  simIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  simIconText: {
    fontSize: 14,
    fontWeight: "700",
  },
  simCardItemInfo: {
    flex: 1,
    gap: 4,
  },
  simCardItemTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  simCardItemTitle: {
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
  },
  defaultBadge: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  defaultBadgeText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  simCardItemSubtitle: {
    fontSize: 12,
    fontWeight: "500",
  },
  simCardItemDetails: {
    gap: 6,
    marginTop: 4,
  },
  simCardItemDetailRow: {
    flexDirection: "row",
    gap: 16,
    flexWrap: "wrap",
  },
  simCardItemDetailItem: {
    gap: 2,
  },
  simCardItemDetailLabel: {
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  simCardItemDetailValue: {
    fontSize: 12,
    fontWeight: "700",
  },
  simCardItemDetailMeta: {
    fontSize: 10,
    fontWeight: "500",
  },
  simCardText: {
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 8,
  },
});

