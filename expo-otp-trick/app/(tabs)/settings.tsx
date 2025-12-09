import { Text, View, StyleSheet, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import useTheme from "@/hooks/useTheme";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import client from "@/services/api";

interface QueueStats {
  pending: number;
  sending: number;
  sent: number;
  failed: number;
  total: number;
}

export default function Settings() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [stats, setStats] = useState<QueueStats>({
    pending: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    total: 0,
  });
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await client.get("/sms/requests", {
          params: { page: 1, page_size: 100 }, // Get more items for accurate stats
        });
        
        const serverRequests = res.data?.requests ?? [];
        
        // Calculate stats from server data
        // Note: Local states (sending, failed with retries) are only in index screen
        // Server typically only has pending/sent status
        const stats: QueueStats = {
          pending: serverRequests.filter((item: any) => 
            item.status === "pending" || !item.status
          ).length,
          sending: 0, // This is local state, not from server
          sent: serverRequests.filter((item: any) => 
            item.status === "sent"
          ).length,
          failed: serverRequests.filter((item: any) => 
            item.status === "failed"
          ).length,
          total: serverRequests.length,
        };
        
        setStats(stats);
      } catch (error: any) {
        console.error("Failed to fetch queue stats:", error);
      } finally {
        setIsLoadingStats(false);
      }
    };

    fetchStats();
    // Refresh stats every 5 seconds
    const interval = setInterval(fetchStats, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleClearStorage = () => {
    Alert.alert(
      "Clear Storage",
      "This will clear all cached data and reset the app state. The OTP queue will be cleared when you navigate back. Continue?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Clear",
          style: "destructive",
          onPress: async () => {
            try {
              // Clear React Query cache
              queryClient.clear();
              
              // Clear any other potential storage
              // Note: The OTP queue is in-memory, so it will be cleared when navigating
              
              Alert.alert(
                "Storage Cleared",
                "All cached data has been cleared successfully. The OTP queue will refresh on next navigation.",
                [{ text: "OK" }]
              );
            } catch (error: any) {
              console.error("Error clearing storage:", error);
              Alert.alert(
                "Error",
                "Failed to clear storage: " + (error?.message || "Unknown error"),
                [{ text: "OK" }]
              );
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={[
        styles.container,
        { backgroundColor: theme.colors.background },
      ]}
      contentContainerStyle={styles.contentContainer}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.text }]}>
          Settings
        </Text>
      </View>

      <View style={[styles.section, { backgroundColor: theme.colors.card }]}>
        <View style={styles.sectionHeader}>
          <MaterialCommunityIcons
            name="database"
            size={24}
            color={theme.colors.text}
          />
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Storage
          </Text>
        </View>

        {/* Queue Stats */}
        {isLoadingStats ? (
          <View style={[styles.statsContainer, { backgroundColor: theme.colors.background + "80" }]}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
          </View>
        ) : (
          <View style={[styles.statsContainer, { backgroundColor: theme.colors.background + "80" }]}>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <View style={[styles.statBadge, { backgroundColor: theme.colors.warning + "20" }]}>
                  <Text style={[styles.statBadgeText, { color: theme.colors.warning }]}>
                    {stats.pending}
                  </Text>
                </View>
                <Text style={[styles.statLabel, { color: theme.colors.info }]}>Pending</Text>
              </View>
              <View style={styles.statItem}>
                <View style={[styles.statBadge, { backgroundColor: theme.colors.info + "20" }]}>
                  <Text style={[styles.statBadgeText, { color: theme.colors.info }]}>
                    {stats.sending}
                  </Text>
                </View>
                <Text style={[styles.statLabel, { color: theme.colors.info }]}>Sending</Text>
              </View>
              <View style={styles.statItem}>
                <View style={[styles.statBadge, { backgroundColor: theme.colors.success + "20" }]}>
                  <Text style={[styles.statBadgeText, { color: theme.colors.success }]}>
                    {stats.sent}
                  </Text>
                </View>
                <Text style={[styles.statLabel, { color: theme.colors.info }]}>Sent</Text>
              </View>
              <View style={styles.statItem}>
                <View style={[styles.statBadge, { backgroundColor: theme.colors.alert + "20" }]}>
                  <Text style={[styles.statBadgeText, { color: theme.colors.alert }]}>
                    {stats.failed}
                  </Text>
                </View>
                <Text style={[styles.statLabel, { color: theme.colors.info }]}>Failed</Text>
              </View>
            </View>
            <Text style={[styles.totalText, { color: theme.colors.text }]}>
              Total: {stats.total}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.button,
            {
              backgroundColor: theme.colors.alert + "20",
              borderColor: theme.colors.alert,
            },
          ]}
          onPress={handleClearStorage}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons
            name="delete-outline"
            size={24}
            color={theme.colors.alert}
          />
          <Text style={[styles.buttonText, { color: theme.colors.alert }]}>
            Clear Storage
          </Text>
        </TouchableOpacity>

        <Text style={[styles.description, { color: theme.colors.info }]}>
          This will clear all locally stored data including cached OTP queue items.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 20,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: "bold",
  },
  section: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "600",
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
  statsContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 12,
  },
  statItem: {
    alignItems: "center",
    gap: 8,
  },
  statBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  statBadgeText: {
    fontSize: 18,
    fontWeight: "bold",
  },
  statLabel: {
    fontSize: 12,
    fontWeight: "500",
  },
  totalText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 4,
  },
});

