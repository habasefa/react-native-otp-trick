package com.senddirectsms;

import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.module.annotations.ReactModule;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.telephony.SmsManager;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;
import android.telephony.TelephonyManager;
import android.util.Log;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@ReactModule(name = SendDirectSmsModule.NAME)
public class SendDirectSmsModule extends ReactContextBaseJavaModule {
  public static final String NAME = "SendDirectSms";
  private static final String TAG = "SendDirectSmsModule";
  private static final String SMS_SENT = "SMS_SENT";
  private static final String SMS_DELIVERED = "SMS_DELIVERED";
  
  private ReactApplicationContext reactContext;
  private BroadcastReceiver sentReceiver;
  private BroadcastReceiver deliveredReceiver;
  private int requestCodeCounter = 0;
  private Map<Integer, Promise> pendingPromises = new HashMap<>();

  public SendDirectSmsModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
  }

  @Override
  @NonNull
  public String getName() {
    return NAME;
  }

  @ReactMethod
  public void sendDirectSms(String phoneNumber, String msg, Promise promise) {
    try {
      SmsManager smsManager = SmsManager.getDefault();
      
      // Create PendingIntents for success/failure callbacks
      int sentRequestCode = requestCodeCounter++;
      int deliveredRequestCode = requestCodeCounter++;
      
      Intent sentIntent = new Intent(SMS_SENT);
      sentIntent.putExtra("requestCode", sentRequestCode);
      sentIntent.putExtra("phoneNumber", phoneNumber);
      
      Intent deliveredIntent = new Intent(SMS_DELIVERED);
      deliveredIntent.putExtra("requestCode", deliveredRequestCode);
      deliveredIntent.putExtra("phoneNumber", phoneNumber);
      
      PendingIntent sentPendingIntent = PendingIntent.getBroadcast(
        reactContext,
        sentRequestCode,
        sentIntent,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
      );
      
      PendingIntent deliveredPendingIntent = PendingIntent.getBroadcast(
        reactContext,
        deliveredRequestCode,
        deliveredIntent,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
      );
      
      // Store promise for later resolution
      pendingPromises.put(sentRequestCode, promise);
      
      // Register broadcast receivers
      registerReceivers();
      
      // Send SMS with callbacks
      smsManager.sendTextMessage(
        phoneNumber,
        null,
        msg,
        sentPendingIntent,
        deliveredPendingIntent
      );
      
    } catch (Exception ex) {
      Log.e(TAG, "Error sending SMS: " + ex.getMessage(), ex);
      promise.reject("SEND_SMS_ERROR", "Failed to send SMS: " + ex.getMessage(), ex);
    }
  }

  @ReactMethod
  public void sendDirectSmsToSim(String phoneNumber, String msg, int subscriptionId, Promise promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
        SmsManager smsManager = SmsManager.getSmsManagerForSubscriptionId(subscriptionId);
        
        int sentRequestCode = requestCodeCounter++;
        int deliveredRequestCode = requestCodeCounter++;
        
        Intent sentIntent = new Intent(SMS_SENT);
        sentIntent.putExtra("requestCode", sentRequestCode);
        sentIntent.putExtra("phoneNumber", phoneNumber);
        sentIntent.putExtra("subscriptionId", subscriptionId);
        
        Intent deliveredIntent = new Intent(SMS_DELIVERED);
        deliveredIntent.putExtra("requestCode", deliveredRequestCode);
        deliveredIntent.putExtra("phoneNumber", phoneNumber);
        deliveredIntent.putExtra("subscriptionId", subscriptionId);
        
        PendingIntent sentPendingIntent = PendingIntent.getBroadcast(
          reactContext,
          sentRequestCode,
          sentIntent,
          PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        
        PendingIntent deliveredPendingIntent = PendingIntent.getBroadcast(
          reactContext,
          deliveredRequestCode,
          deliveredIntent,
          PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        
        // Store promise for later resolution
        pendingPromises.put(sentRequestCode, promise);
        
        // Register broadcast receivers
        registerReceivers();
        
        smsManager.sendTextMessage(
          phoneNumber,
          null,
          msg,
          sentPendingIntent,
          deliveredPendingIntent
        );
      } else {
        promise.reject("UNSUPPORTED", "Sending to specific SIM requires Android 5.1+");
      }
    } catch (Exception ex) {
      Log.e(TAG, "Error sending SMS to SIM: " + ex.getMessage(), ex);
      promise.reject("SEND_SMS_ERROR", "Failed to send SMS: " + ex.getMessage(), ex);
    }
  }

  private void registerReceivers() {
    // Unregister previous receivers if any
    unregisterReceivers();
    
    sentReceiver = new BroadcastReceiver() {
      @Override
      public void onReceive(Context context, Intent intent) {
        int resultCode = getResultCode();
        int receivedRequestCode = intent.getIntExtra("requestCode", -1);
        
        Promise promise = pendingPromises.remove(receivedRequestCode);
        if (promise != null) {
          WritableMap result = Arguments.createMap();
          result.putString("phoneNumber", intent.getStringExtra("phoneNumber"));
          
          if (resultCode == android.app.Activity.RESULT_OK) {
            result.putString("status", "sent");
            result.putString("message", "SMS sent successfully");
            Log.d(TAG, "SMS sent successfully");
            promise.resolve(result);
          } else {
            result.putString("status", "failed");
            String errorMsg = "Unknown error";
            switch (resultCode) {
              case SmsManager.RESULT_ERROR_GENERIC_FAILURE:
                errorMsg = "Generic failure";
                break;
              case SmsManager.RESULT_ERROR_NO_SERVICE:
                errorMsg = "No service";
                break;
              case SmsManager.RESULT_ERROR_NULL_PDU:
                errorMsg = "Null PDU";
                break;
              case SmsManager.RESULT_ERROR_RADIO_OFF:
                errorMsg = "Radio off";
                break;
            }
            result.putString("message", "SMS failed: " + errorMsg);
            result.putString("error", errorMsg);
            Log.e(TAG, "SMS failed: " + errorMsg);
            promise.resolve(result);
          }
        }
      }
    };
    
    deliveredReceiver = new BroadcastReceiver() {
      @Override
      public void onReceive(Context context, Intent intent) {
        int resultCode = getResultCode();
        int receivedRequestCode = intent.getIntExtra("requestCode", -1);
        
        // Log delivery status (we don't need to resolve promise here as it's already resolved)
        if (resultCode == android.app.Activity.RESULT_OK) {
          Log.d(TAG, "SMS delivered successfully for request: " + receivedRequestCode);
        } else {
          Log.d(TAG, "SMS delivery failed for request: " + receivedRequestCode);
        }
      }
    };
    
    // Register receivers with appropriate export flag for Android 13+ (API 33+)
    IntentFilter sentFilter = new IntentFilter(SMS_SENT);
    IntentFilter deliveredFilter = new IntentFilter(SMS_DELIVERED);
    
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      // Android 13+ requires explicit export flag
      reactContext.registerReceiver(sentReceiver, sentFilter, Context.RECEIVER_NOT_EXPORTED);
      reactContext.registerReceiver(deliveredReceiver, deliveredFilter, Context.RECEIVER_NOT_EXPORTED);
    } else {
      // For older Android versions, use the traditional method
      reactContext.registerReceiver(sentReceiver, sentFilter);
      reactContext.registerReceiver(deliveredReceiver, deliveredFilter);
    }
  }

  private void unregisterReceivers() {
    try {
      if (sentReceiver != null) {
        reactContext.unregisterReceiver(sentReceiver);
        sentReceiver = null;
      }
      if (deliveredReceiver != null) {
        reactContext.unregisterReceiver(deliveredReceiver);
        deliveredReceiver = null;
      }
    } catch (Exception e) {
      Log.e(TAG, "Error unregistering receivers: " + e.getMessage());
    }
  }

  @RequiresApi(api = Build.VERSION_CODES.LOLLIPOP_MR1)
  @ReactMethod
  public void getAvailableSimCards(Promise promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP_MR1) {
        promise.reject("UNSUPPORTED", "Getting SIM cards requires Android 5.1+");
        return;
      }
      
      SubscriptionManager subscriptionManager = SubscriptionManager.from(reactContext);
      List<SubscriptionInfo> subscriptionInfos = subscriptionManager.getActiveSubscriptionInfoList();
      
      WritableArray simCards = Arguments.createArray();
      
      if (subscriptionInfos != null && !subscriptionInfos.isEmpty()) {
        TelephonyManager telephonyManager = (TelephonyManager) reactContext.getSystemService(Context.TELEPHONY_SERVICE);
        
        for (SubscriptionInfo info : subscriptionInfos) {
          WritableMap simCard = Arguments.createMap();
          simCard.putInt("subscriptionId", info.getSubscriptionId());
          simCard.putString("carrierName", info.getCarrierName() != null ? info.getCarrierName().toString() : "Unknown");
          simCard.putString("displayName", info.getDisplayName() != null ? info.getDisplayName().toString() : "Unknown");
          simCard.putInt("slotIndex", info.getSimSlotIndex());
          simCard.putString("number", info.getNumber() != null ? info.getNumber() : "");
          simCard.putString("countryIso", info.getCountryIso() != null ? info.getCountryIso() : "");
          simCard.putInt("mcc", info.getMcc());
          simCard.putInt("mnc", info.getMnc());
          
          // Get additional info from TelephonyManager
          if (telephonyManager != null) {
            try {
              TelephonyManager specificTelephonyManager = telephonyManager.createForSubscriptionId(info.getSubscriptionId());
              if (specificTelephonyManager != null) {
                simCard.putString("simOperatorName", specificTelephonyManager.getSimOperatorName() != null ? specificTelephonyManager.getSimOperatorName() : "");
                simCard.putString("simOperator", specificTelephonyManager.getSimOperator() != null ? specificTelephonyManager.getSimOperator() : "");
                simCard.putString("phoneNumber", specificTelephonyManager.getLine1Number() != null ? specificTelephonyManager.getLine1Number() : "");
              }
            } catch (Exception e) {
              Log.e(TAG, "Error getting telephony info: " + e.getMessage());
            }
          }
          
          simCards.pushMap(simCard);
        }
      }
      
      WritableMap result = Arguments.createMap();
      result.putArray("simCards", simCards);
      result.putInt("count", simCards.size());
      promise.resolve(result);
      
    } catch (Exception ex) {
      Log.e(TAG, "Error getting SIM cards: " + ex.getMessage(), ex);
      promise.reject("GET_SIM_CARDS_ERROR", "Failed to get SIM cards: " + ex.getMessage(), ex);
    }
  }

  @RequiresApi(api = Build.VERSION_CODES.LOLLIPOP_MR1)
  @ReactMethod
  public void getDefaultSimCard(Promise promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP_MR1) {
        promise.reject("UNSUPPORTED", "Getting default SIM requires Android 5.1+");
        return;
      }
      
      SubscriptionManager subscriptionManager = SubscriptionManager.from(reactContext);
      int defaultSmsSubscriptionId = subscriptionManager.getDefaultSmsSubscriptionId();
      
      if (defaultSmsSubscriptionId == SubscriptionManager.INVALID_SUBSCRIPTION_ID) {
        WritableMap result = Arguments.createMap();
        result.putBoolean("available", false);
        result.putString("message", "No default SIM card found");
        promise.resolve(result);
        return;
      }
      
      SubscriptionInfo subscriptionInfo = subscriptionManager.getActiveSubscriptionInfo(defaultSmsSubscriptionId);
      
      if (subscriptionInfo == null) {
        WritableMap result = Arguments.createMap();
        result.putBoolean("available", false);
        result.putString("message", "Default SIM card info not available");
        promise.resolve(result);
        return;
      }
      
      WritableMap simCard = Arguments.createMap();
      simCard.putBoolean("available", true);
      simCard.putInt("subscriptionId", subscriptionInfo.getSubscriptionId());
      simCard.putString("carrierName", subscriptionInfo.getCarrierName() != null ? subscriptionInfo.getCarrierName().toString() : "Unknown");
      simCard.putString("displayName", subscriptionInfo.getDisplayName() != null ? subscriptionInfo.getDisplayName().toString() : "Unknown");
      simCard.putInt("slotIndex", subscriptionInfo.getSimSlotIndex());
      simCard.putString("number", subscriptionInfo.getNumber() != null ? subscriptionInfo.getNumber() : "");
      simCard.putString("countryIso", subscriptionInfo.getCountryIso() != null ? subscriptionInfo.getCountryIso() : "");
      simCard.putInt("mcc", subscriptionInfo.getMcc());
      simCard.putInt("mnc", subscriptionInfo.getMnc());
      
      // Get additional info from TelephonyManager
      TelephonyManager telephonyManager = (TelephonyManager) reactContext.getSystemService(Context.TELEPHONY_SERVICE);
      if (telephonyManager != null) {
        try {
          TelephonyManager specificTelephonyManager = telephonyManager.createForSubscriptionId(defaultSmsSubscriptionId);
          if (specificTelephonyManager != null) {
            simCard.putString("simOperatorName", specificTelephonyManager.getSimOperatorName() != null ? specificTelephonyManager.getSimOperatorName() : "");
            simCard.putString("simOperator", specificTelephonyManager.getSimOperator() != null ? specificTelephonyManager.getSimOperator() : "");
            simCard.putString("phoneNumber", specificTelephonyManager.getLine1Number() != null ? specificTelephonyManager.getLine1Number() : "");
          }
        } catch (Exception e) {
          Log.e(TAG, "Error getting telephony info: " + e.getMessage());
        }
      }
      
      promise.resolve(simCard);
      
    } catch (Exception ex) {
      Log.e(TAG, "Error getting default SIM: " + ex.getMessage(), ex);
      promise.reject("GET_DEFAULT_SIM_ERROR", "Failed to get default SIM: " + ex.getMessage(), ex);
    }
  }

  @RequiresApi(api = Build.VERSION_CODES.LOLLIPOP_MR1)
  @ReactMethod
  public void getSimCardInfo(int subscriptionId, Promise promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP_MR1) {
        promise.reject("UNSUPPORTED", "Getting SIM card info requires Android 5.1+");
        return;
      }
      
      SubscriptionManager subscriptionManager = SubscriptionManager.from(reactContext);
      SubscriptionInfo subscriptionInfo = subscriptionManager.getActiveSubscriptionInfo(subscriptionId);
      
      if (subscriptionInfo == null) {
        promise.reject("SIM_NOT_FOUND", "SIM card with subscription ID " + subscriptionId + " not found");
        return;
      }
      
      WritableMap simCard = Arguments.createMap();
      simCard.putInt("subscriptionId", subscriptionInfo.getSubscriptionId());
      simCard.putString("carrierName", subscriptionInfo.getCarrierName() != null ? subscriptionInfo.getCarrierName().toString() : "Unknown");
      simCard.putString("displayName", subscriptionInfo.getDisplayName() != null ? subscriptionInfo.getDisplayName().toString() : "Unknown");
      simCard.putInt("slotIndex", subscriptionInfo.getSimSlotIndex());
      simCard.putString("number", subscriptionInfo.getNumber() != null ? subscriptionInfo.getNumber() : "");
      simCard.putString("countryIso", subscriptionInfo.getCountryIso() != null ? subscriptionInfo.getCountryIso() : "");
      simCard.putInt("mcc", subscriptionInfo.getMcc());
      simCard.putInt("mnc", subscriptionInfo.getMnc());
      
      // Get additional info from TelephonyManager
      TelephonyManager telephonyManager = (TelephonyManager) reactContext.getSystemService(Context.TELEPHONY_SERVICE);
      if (telephonyManager != null) {
        try {
          TelephonyManager specificTelephonyManager = telephonyManager.createForSubscriptionId(subscriptionId);
          if (specificTelephonyManager != null) {
            simCard.putString("simOperatorName", specificTelephonyManager.getSimOperatorName() != null ? specificTelephonyManager.getSimOperatorName() : "");
            simCard.putString("simOperator", specificTelephonyManager.getSimOperator() != null ? specificTelephonyManager.getSimOperator() : "");
            simCard.putString("phoneNumber", specificTelephonyManager.getLine1Number() != null ? specificTelephonyManager.getLine1Number() : "");
            simCard.putInt("simState", specificTelephonyManager.getSimState());
            simCard.putBoolean("isNetworkRoaming", specificTelephonyManager.isNetworkRoaming());
          }
        } catch (Exception e) {
          Log.e(TAG, "Error getting telephony info: " + e.getMessage());
        }
      }
      
      promise.resolve(simCard);
      
    } catch (Exception ex) {
      Log.e(TAG, "Error getting SIM card info: " + ex.getMessage(), ex);
      promise.reject("GET_SIM_INFO_ERROR", "Failed to get SIM card info: " + ex.getMessage(), ex);
    }
  }

  @Override
  public void onCatalystInstanceDestroy() {
    super.onCatalystInstanceDestroy();
    unregisterReceivers();
  }
}
