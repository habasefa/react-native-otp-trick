import * as React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SendDirectSms } from 'react-native-send-direct-sms';
import PhoneInput from 'react-native-phone-input';
import CountryPicker, { type CountryCode, type Country } from 'react-native-country-picker-modal';
import { parsePhoneNumber, isValidPhoneNumber } from 'libphonenumber-js';
import { Colors } from './Colors';
import OTPQueueScreen from './screens/OTPQueueScreen';

type Screen = 'sms' | 'otp-queue';

export default function App() {
  const [currentScreen, setCurrentScreen] = React.useState<Screen>('otp-queue');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [bodySMS, setBodySMS] = React.useState('Hello World');
  const [isValid, setIsValid] = React.useState(false);
  const [isSending, setIsSending] = React.useState(false);
  const [countryCode, setCountryCode] = React.useState<CountryCode>('ET');
  const [isCountryPickerVisible, setIsCountryPickerVisible] = React.useState(false);
  const phoneInputRef = React.useRef<PhoneInput>(null);
  const theme = Colors.light; // You can add theme switching logic later

  const onOpenCountryPicker = () => {
    setIsCountryPickerVisible(true);
  };

  const selectCountry = (country: Country) => {
    setCountryCode(country.cca2);
    if (phoneInputRef.current) {
      phoneInputRef.current.selectCountry(country.cca2.toLowerCase());
    }
    setIsCountryPickerVisible(false);
  };

  const handlePhoneChange = (number: string, iso2?: string) => {
    setPhoneNumber(number);
    if (iso2) {
      setCountryCode(iso2.toUpperCase() as CountryCode);
    }
    
    if (number && phoneInputRef.current) {
      try {
        const fullNumber = phoneInputRef.current.getValue();
        if (fullNumber) {
          const isValidNumber = isValidPhoneNumber(fullNumber);
          setIsValid(isValidNumber);
        } else {
          setIsValid(false);
        }
      } catch (error) {
        setIsValid(false);
      }
    } else {
      setIsValid(false);
    }
  };

  function sendSmsData() {
    // Get the full phone number from the component
    const fullNumber = phoneInputRef.current?.getValue() || phoneNumber;
    
    if (!fullNumber) {
      Alert.alert('Invalid Number', 'Please enter a phone number');
      return;
    }

    // Validate the phone number
    let isValidNumber = false;
    try {
      isValidNumber = isValidPhoneNumber(fullNumber);
    } catch (error) {
      isValidNumber = false;
    }

    if (!isValidNumber) {
      Alert.alert('Invalid Number', 'Please enter a valid phone number');
      return;
    }

    if (!bodySMS.trim()) {
      Alert.alert('Empty Message', 'Please enter a message to send');
      return;
    }

    setIsSending(true);
    
    // Format phone number to E.164 format for sending
    let formattedNumber = fullNumber;
    try {
      const parsed = parsePhoneNumber(fullNumber);
      formattedNumber = parsed.format('E.164');
    } catch (error) {
      // If parsing fails, use the number as is
      console.log('Phone parsing error:', error);
    }

    SendDirectSms(formattedNumber, bodySMS)
      .then((res: any) => {
        console.log(res);
        Alert.alert('Success', 'SMS sent successfully!');
        setIsSending(false);
        setPhoneNumber('');
        setBodySMS('Hello World');
        if (phoneInputRef.current) {
          phoneInputRef.current.setValue('');
        }
      })
      .catch((err: any) => {
        console.error( err);
        Alert.alert('Error', err || 'Failed to send SMS');
        setIsSending(false);
      });
  }

  if (currentScreen === 'otp-queue') {
    return (
      <View style={styles.appContainer}>
        <OTPQueueScreen />
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tab, currentScreen === 'otp-queue' && styles.tabActive]}
            onPress={() => setCurrentScreen('otp-queue')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, currentScreen === 'otp-queue' && styles.tabTextActive]}>
              📋 OTP Queue
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, currentScreen === 'sms' && styles.tabActive]}
            onPress={() => setCurrentScreen('sms')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, currentScreen === 'sms' && styles.tabTextActive]}>
              💬 Send SMS
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.appContainer}>
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: theme.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Send SMS</Text>
            <Text style={[styles.subtitle, { color: theme.info }]}>
              Send a direct SMS message
            </Text>
          </View>

        <View style={styles.formContainer}>
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: theme.text }]}>
              Recipient Phone Number
            </Text>
            <View
              style={[
                styles.phoneInputContainer,
                {
                  backgroundColor: theme.textInputBg,
                },
              ]}
            >
              <View style={styles.phoneInputWrapper}>
                <CountryPicker
                  visible={isCountryPickerVisible}
                  onClose={() => setIsCountryPickerVisible(false)}
                  onSelect={selectCountry}
                  onOpen={onOpenCountryPicker}
                  countryCode={countryCode}
                  withFilter
                  withFlagButton
                  withCountryNameButton={false}
                  withAlphaFilter
                  withCallingCode
                  withEmoji
                />
                <View style={styles.phoneInputInner}>
                  <PhoneInput
                    ref={phoneInputRef}
                    initialCountry="et"
                    onChangePhoneNumber={handlePhoneChange}
                    textStyle={[styles.phoneInputText, { color: theme.text }]}
                    textProps={{
                      placeholder: 'Enter phone number',
                      placeholderTextColor: theme.placeholder,
                      editable: true,
                    }}
                    flagStyle={{ width: 0, height: 0, opacity: 0 }}
                    style={styles.phoneInput}
                  />
                </View>
              </View>
            </View>
            {phoneNumber && !isValid && (
              <Text style={[styles.errorText, { color: theme.alert }]}>
                Please enter a valid phone number
              </Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: theme.text }]}>
              Message
            </Text>
            <TextInput
              value={bodySMS}
              onChangeText={setBodySMS}
              placeholder="Enter your message"
              placeholderTextColor={theme.placeholder}
              style={[
                styles.textInput,
                {
                  backgroundColor: theme.textInputBg,
                  color: theme.text,
                },
              ]}
              multiline
              numberOfLines={6}
              textAlignVertical="top"
              editable={true}
            />
            <Text style={[styles.charCount, { color: theme.info }]}>
              {bodySMS.length} characters
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.sendButton,
              {
                backgroundColor:
                  isValid && bodySMS.trim() && !isSending
                    ? theme.buttonPrimary
                    : theme.secondary,
              },
            ]}
            onPress={sendSmsData}
            disabled={!isValid || !bodySMS.trim() || isSending}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.sendButtonLabel,
                { color: theme.buttonPrimaryText },
              ]}
            >
              {isSending ? 'Sending...' : 'Send SMS'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, currentScreen === 'otp-queue' && styles.tabActive]}
          onPress={() => setCurrentScreen('otp-queue')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, currentScreen === 'otp-queue' && styles.tabTextActive]}>
            📋 OTP Queue
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, currentScreen === 'sms' && styles.tabActive]}
          onPress={() => setCurrentScreen('sms')}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, currentScreen === 'sms' && styles.tabTextActive]}>
            💬 Send SMS
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.light.card,
    borderTopWidth: 1,
    borderTopColor: Colors.light.border,
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: -2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    marginHorizontal: 8,
  },
  tabActive: {
    backgroundColor: Colors.light.buttonPrimary + '15',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.light.info,
  },
  tabTextActive: {
    color: Colors.light.buttonPrimary,
    fontWeight: '700',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 32,
    alignItems: 'center',
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '400',
  },
  formContainer: {
    width: '100%',
  },
  inputGroup: {
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    letterSpacing: 0.2,
  },
  phoneInputContainer: {
    borderRadius: 12,
    paddingHorizontal: 4,
    minHeight: 56,
    justifyContent: 'center',
  },
  phoneInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    width: '100%',
  },
  phoneInputInner: {
    flex: 1,
    marginLeft: 8,
    height: 56,
  },
  phoneInput: {
    flex: 1,
    height: 56,
    width: '100%',
  },
  phoneInputText: {
    fontSize: 16,
    paddingVertical: 0,
  },
  flagStyle: {
    width: 32,
    height: 24,
  },
  textInput: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    fontSize: 16,
    minHeight: 120,
    maxHeight: 200,
  },
  errorText: {
    fontSize: 12,
    marginTop: 8,
    fontWeight: '500',
  },
  charCount: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'right',
  },
  sendButton: {
    width: '100%',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  sendButtonLabel: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});
