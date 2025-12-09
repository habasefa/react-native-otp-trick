import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  PermissionsAndroid,
} from "react-native";
import useTheme from "@/hooks/useTheme";
import { SendDirectSms } from "../../../src/index";
import { MaterialCommunityIcons } from "@expo/vector-icons";

const SendScreen: React.FC = () => {
  const theme = useTheme();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [bodySMS, setBodySMS] = useState("Hello World");
  const [isSendingSMS, setIsSendingSMS] = useState(false);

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

  const handleSendSMS = async () => {
    if (!phoneNumber.trim()) {
      Alert.alert("Invalid number", "Please enter a phone number");
      return;
    }
    if (!bodySMS.trim()) {
      Alert.alert("Empty message", "Please enter a message to send");
      return;
    }

    const hasPermission = await requestSmsPermission();
    if (!hasPermission) {
      Alert.alert(
        "Permission Required",
        "SMS permission is required to send messages. Please grant permission to continue."
      );
      return;
    }

    setIsSendingSMS(true);
    try {
      let formatted = phoneNumber.trim();
      if (formatted.startsWith("+")) {
        formatted = formatted.substring(1);
      }

      const result = await SendDirectSms(formatted, bodySMS);
      console.log("[SMS] result", result);
      Alert.alert("Success", "SMS sent successfully");
      setPhoneNumber("");
      setBodySMS("Hello World");
    } catch (error: any) {
      console.error("[SMS] error", error);
      const errorMessage = error?.message || "Failed to send SMS";
      if (errorMessage.toLowerCase().includes("permission")) {
        Alert.alert(
          "Permission Error",
          "SMS permission was denied. Please grant permission and try again.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Grant Permission",
              onPress: async () => {
                const granted = await requestSmsPermission();
                if (granted) {
                  handleSendSMS();
                }
              },
            },
          ]
        );
      } else {
        Alert.alert("Error", errorMessage);
      }
    } finally {
      setIsSendingSMS(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <StatusBar style="auto" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: 16, paddingBottom: 120, paddingTop: 20 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.hero,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                shadowColor: theme.colors.text,
              },
            ]}
          >
            <Text style={[styles.heroTitle, { color: theme.colors.text }]}>
              Send SMS
            </Text>
            <Text style={[styles.heroSubtitle, { color: theme.colors.info }]}>
              Send a direct message to a recipient.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.colors.text }]}>
                Recipient Phone Number
              </Text>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.card,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name="phone-outline"
                  size={20}
                  color={theme.colors.info}
                  style={styles.leftIcon}
                />
                <TextInput
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  placeholder="Enter phone number"
                  placeholderTextColor={theme.colors.placeholder}
                  keyboardType="phone-pad"
                  style={[styles.input, { color: theme.colors.text }]}
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.colors.text }]}>Message</Text>
              <View
                style={[
                  styles.textAreaWrapper,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.card,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name="message-text-outline"
                  size={20}
                  color={theme.colors.info}
                  style={styles.leftIcon}
                />
                <TextInput
                  value={bodySMS}
                  onChangeText={setBodySMS}
                  placeholder="Enter your message"
                  placeholderTextColor={theme.colors.placeholder}
                  multiline
                  numberOfLines={6}
                  textAlignVertical="top"
                  style={[styles.textArea, { color: theme.colors.text }]}
                />
              </View>
              <Text style={[styles.charCount, { color: theme.colors.info }]}>
                {bodySMS.length} characters
              </Text>
            </View>

            <Pressable
              onPress={handleSendSMS}
              disabled={!phoneNumber.trim() || !bodySMS.trim() || isSendingSMS}
              style={[
                styles.primaryButton,
                {
                  backgroundColor:
                    !phoneNumber.trim() || !bodySMS.trim() || isSendingSMS
                      ? theme.colors.secondary
                      : theme.colors.buttonPrimary,
                  shadowColor: theme.colors.text,
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: theme.colors.buttonPrimaryText },
                ]}
              >
                {isSendingSMS ? "Sending..." : "Send SMS"}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default SendScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: 16,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 16,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  hero: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  inputGroup: {
    gap: 8,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
  },
  leftIcon: {
    marginRight: 8,
  },
  textAreaWrapper: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textArea: {
    flex: 1,
    paddingVertical: 6,
    fontSize: 15,
    minHeight: 120,
  },
  charCount: {
    fontSize: 12,
    alignSelf: "flex-end",
  },
  primaryButton: {
    marginTop: 8,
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
});

