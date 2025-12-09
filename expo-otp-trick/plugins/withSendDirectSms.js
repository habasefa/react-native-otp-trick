const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Expo config plugin to link react-native-send-direct-sms from parent directory
 */
const withSendDirectSms = (config) => {
  // Copy native Android files and update MainApplication
  config = withDangerousMod(config, [
    "android",
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const androidProjectPath = path.join(projectRoot, "android");
      const parentModulePath = path.join(projectRoot, "..", "android");

      // Copy Android native module files
      const sourceJavaPath = path.join(parentModulePath, "src", "main", "java", "com", "senddirectsms");
      const destJavaPath = path.join(androidProjectPath, "app", "src", "main", "java", "com", "senddirectsms");

      if (fs.existsSync(sourceJavaPath)) {
        // Ensure destination directory exists
        if (!fs.existsSync(destJavaPath)) {
          fs.mkdirSync(destJavaPath, { recursive: true });
        }

        // Copy Java files
        const javaFiles = ["SendDirectSmsModule.java", "SendDirectSmsPackage.java"];
        javaFiles.forEach((file) => {
          const sourceFile = path.join(sourceJavaPath, file);
          const destFile = path.join(destJavaPath, file);
          if (fs.existsSync(sourceFile)) {
            fs.copyFileSync(sourceFile, destFile);
          }
        });
      }

      // Update MainApplication.kt to register the package
      const mainApplicationPath = path.join(
        androidProjectPath,
        "app",
        "src",
        "main",
        "java",
        "com",
        "hab_asefa",
        "expootptrick",
        "MainApplication.kt"
      );

      if (fs.existsSync(mainApplicationPath)) {
        let mainApplicationContent = fs.readFileSync(mainApplicationPath, "utf8");

        // Check if package is already added
        if (!mainApplicationContent.includes("SendDirectSmsPackage")) {
          // Add import
          if (!mainApplicationContent.includes("import com.senddirectsms.SendDirectSmsPackage")) {
            mainApplicationContent = mainApplicationContent.replace(
              "import expo.modules.ApplicationLifecycleDispatcher",
              "import expo.modules.ApplicationLifecycleDispatcher\nimport com.senddirectsms.SendDirectSmsPackage"
            );
          }

          // Add package to the list
          mainApplicationContent = mainApplicationContent.replace(
            "PackageList(this).packages.apply {\n              // Packages that cannot be autolinked yet can be added manually here, for example:\n              // add(MyReactNativePackage())\n            }",
            "PackageList(this).packages.apply {\n              // Packages that cannot be autolinked yet can be added manually here, for example:\n              add(SendDirectSmsPackage())\n            }"
          );

          fs.writeFileSync(mainApplicationPath, mainApplicationContent);
        }
      }

      return config;
    },
  ]);

  return config;
};

module.exports = withSendDirectSms;

