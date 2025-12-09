import { useColorScheme } from "@/hooks/useColorScheme";
import Colors from "@/constants/Colors";
import { useMemo } from "react";

export default function useTheme() {
  const colorScheme = useColorScheme();
  const theme = colorScheme ?? "light";

  const themeObject = useMemo(() => {
    return {
      colors: Colors[theme],
      spacing: {
        xs: 4,
        sm: 8,
        md: 16,
        lg: 24,
        xl: 32,
      },
      typography: {
        fontSize: {
          xs: 12,
          sm: 14,
          md: 16,
          lg: 18,
          xl: 20,
          xxl: 24,
        },
        weight: {
          normal: "400" as const,
          medium: "500" as const,
          semibold: "600" as const,
          bold: "700" as const,
        },
      },
    };
  }, [theme]);

  return themeObject;
}

