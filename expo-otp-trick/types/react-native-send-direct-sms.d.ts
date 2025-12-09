declare module "react-native-send-direct-sms" {
  export function SendDirectSms(
    phoneNumber: string,
    message: string
  ): Promise<any>;
}

