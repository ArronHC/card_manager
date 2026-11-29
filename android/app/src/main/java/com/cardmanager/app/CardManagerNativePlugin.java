package com.cardmanager.app;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;

/**
 * 卡包专属 Android 原生插件：
 * 1. 动态开关 FLAG_SECURE 防截屏保护
 * 2. 原生 BiometricPrompt 指纹/面容验证
 * 3. 原生 SAF（ACTION_CREATE_DOCUMENT / ACTION_OPEN_DOCUMENT）读写 .cmvault 备份文件
 */
@CapacitorPlugin(name = "CardManagerNative")
public class CardManagerNativePlugin extends Plugin {
    private String pendingBackupContent;

    @PluginMethod
    public void setScreenSecurity(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (enabled) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void isBiometricAvailable(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.BIOMETRIC_WEAK;
        int status = manager.canAuthenticate(authenticators);

        JSObject ret = new JSObject();
        if (status == BiometricManager.BIOMETRIC_SUCCESS) {
            ret.put("available", true);
        } else {
            ret.put("available", false);
            if (status == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
                ret.put("reason", "系统尚未录入指纹或面容");
            } else {
                ret.put("reason", "当前设备不支持生物识别");
            }
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticateBiometric(PluginCall call) {
        Activity activity = getActivity();
        if (!(activity instanceof FragmentActivity)) {
            JSObject ret = new JSObject();
            ret.put("verified", false);
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "验证身份");
        String subtitle = call.getString("subtitle", "");
        String negative = call.getString("negativeButtonText", "使用 PIN");

        FragmentActivity fragmentActivity = (FragmentActivity) activity;
        fragmentActivity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(getContext());
            BiometricPrompt prompt = new BiometricPrompt(
                    fragmentActivity,
                    executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(
                                @NonNull BiometricPrompt.AuthenticationResult result) {
                            JSObject ret = new JSObject();
                            ret.put("verified", true);
                            call.resolve(ret);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            JSObject ret = new JSObject();
                            ret.put("verified", false);
                            call.resolve(ret);
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            // 单次未匹配，系统会允许重试，此处不提前结束 call
                        }
                    }
            );

            BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setNegativeButtonText(negative)
                    .setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG
                                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                    );
            if (subtitle != null && !subtitle.isEmpty()) {
                builder.setSubtitle(subtitle);
            }
            prompt.authenticate(builder.build());
        });
    }

    @PluginMethod
    public void saveBackupFile(PluginCall call) {
        String filename = call.getString("filename", "card-manager-backup.cmvault");
        String content = call.getString("content");
        if (content == null) {
            call.reject("缺少备份内容");
            return;
        }
        pendingBackupContent = content;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, filename);

        startActivityForResult(call, intent, "handleSaveBackupResult");
    }

    @ActivityCallback
    private void handleSaveBackupResult(PluginCall call, ActivityResult result) {
        String content = pendingBackupContent;
        pendingBackupContent = null;

        if (call == null) return;
        JSObject ret = new JSObject();

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            ret.put("saved", false);
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null || content == null) {
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }

        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) {
                ret.put("saved", false);
                call.resolve(ret);
                return;
            }
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.flush();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("写入备份文件失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openBackupFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "handleOpenBackupResult");
    }

    @ActivityCallback
    private void handleOpenBackupResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) {
                call.reject("无法读取所选文件");
                return;
            }
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                char[] buf = new char[4096];
                int n;
                while ((n = reader.read(buf)) != -1) {
                    sb.append(buf, 0, n);
                }
            }
            ret.put("content", sb.toString());
            ret.put("name", resolveDisplayName(uri));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("读取备份文件失败: " + e.getMessage());
        }
    }

    private String resolveDisplayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(
                uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return cursor.getString(idx);
            }
        } catch (Exception ignored) {
        }
        return "backup.cmvault";
    }
}
