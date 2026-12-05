package com.cardmanager.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.cardmanager.app.scan.CardImageProcessor;
import com.cardmanager.app.scan.CardOcrEngine;
import com.cardmanager.app.scan.CardQuad;
import com.cardmanager.app.scan.CardQuadDetector;
import com.cardmanager.app.scan.CardScanActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 卡包专属 Android 原生插件：
 * 1. 动态开关 FLAG_SECURE 防截屏保护
 * 2. 原生 BiometricPrompt 指纹/面容验证
 * 3. 原生 SAF（ACTION_CREATE_DOCUMENT / ACTION_OPEN_DOCUMENT）读写 .cmvault 备份文件
 */
@CapacitorPlugin(name = "CardManagerNative")
public class CardManagerNativePlugin extends Plugin {
    private String pendingBackupContent;
    private final ExecutorService scanExecutor = Executors.newSingleThreadExecutor();
    private final AtomicReference<PluginCall> pendingScanPicker = new AtomicReference<>();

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

    @PluginMethod
    public void startCardCameraScan(PluginCall call) {
        if (!reserveScanPicker(call)) return;
        Intent intent = new Intent(getContext(), CardScanActivity.class)
                .putExtra(CardScanActivity.EXTRA_SIDE, scanSide(call))
                .putExtra(CardScanActivity.EXTRA_SECURE, Boolean.TRUE.equals(call.getBoolean("screenSecurity", false)))
                .putExtra(CardScanActivity.EXTRA_AUTO_CAPTURE, Boolean.TRUE.equals(call.getBoolean("autoCapture", false)));
        try {
            startActivityForResult(call, intent, "handleCameraScanResult");
        } catch (RuntimeException e) {
            pendingScanPicker.compareAndSet(call, null);
            resolveScanFlag(call, "fallbackToGallery");
        }
    }

    @ActivityCallback
    private void handleCameraScanResult(PluginCall restoredCall, ActivityResult result) {
        PluginCall call = finishScanPicker(restoredCall);
        Intent data = result.getData();
        String session = data == null ? null : data.getStringExtra(CardScanActivity.EXTRA_SESSION_ID);
        CardImageProcessor images = new CardImageProcessor(getContext());
        if (call == null) {
            if (session != null) scanExecutor.execute(() -> images.discard(session));
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            if (session != null) scanExecutor.execute(() -> images.discard(session));
            resolveScanFlag(call, "cancelled");
            return;
        }
        if (data.getBooleanExtra(CardScanActivity.EXTRA_FALLBACK, false)) {
            resolveScanFlag(call, "fallbackToGallery");
            return;
        }
        scanExecutor.execute(() -> {
            Bitmap image = null;
            try {
                image = images.readSession(session);
                JSONArray quad = new JSONArray(data.getStringExtra(CardScanActivity.EXTRA_QUAD));
                call.resolve(scanCaptureResponse(session, image, quad,
                        data.getBooleanExtra(CardScanActivity.EXTRA_QUAD_DETECTED, false), scanSide(call), "camera"));
            } catch (Exception e) {
                if (session != null) images.discard(session);
                resolveScanError(call, "无法读取扫描照片，请重新拍摄");
            } finally {
                if (image != null) image.recycle();
            }
        });
    }

    @PluginMethod
    public void pickCardScanImage(PluginCall call) {
        if (!reserveScanPicker(call)) return;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*");
        try {
            try {
                startActivityForResult(call, intent, "handleCardImageResult");
            } catch (ActivityNotFoundException e) {
                intent.setAction(Intent.ACTION_GET_CONTENT);
                startActivityForResult(call, intent, "handleCardImageResult");
            }
        } catch (RuntimeException e) {
            pendingScanPicker.compareAndSet(call, null);
            resolveScanError(call, "无法打开系统图片选择器");
        }
    }

    @ActivityCallback
    private void handleCardImageResult(PluginCall restoredCall, ActivityResult result) {
        PluginCall call = finishScanPicker(restoredCall);
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            resolveScanFlag(call, "cancelled");
            return;
        }

        scanExecutor.execute(() -> {
            CardImageProcessor images = new CardImageProcessor(getContext());
            String session = null;
            Bitmap image = null;
            try {
                image = images.readGallery(getContext().getContentResolver(), uri);
                session = images.createSession();
                images.store(session, image);
                CardQuadDetector.Result detection = new CardQuadDetector().detect(image);
                call.resolve(scanCaptureResponse(session, image, detection.quad.toJson(),
                        detection.detected, scanSide(call), "gallery"));
            } catch (Exception e) {
                if (session != null) images.discard(session);
                resolveScanError(call, "无法读取所选图片，请选择其他图片");
            } finally {
                if (image != null) image.recycle();
            }
        });
    }

    @PluginMethod
    public void recognizeCardScan(PluginCall call) {
        String session = call.getString("sessionId");
        boolean keep = Boolean.TRUE.equals(call.getBoolean("keepSession", false));
        scanExecutor.execute(() -> {
            long start = SystemClock.elapsedRealtime();
            CardImageProcessor images = new CardImageProcessor(getContext());
            Bitmap image = null;
            Bitmap corrected = null;
            JSObject result = null;
            try {
                if (session == null) throw new IllegalArgumentException("Missing scan session ID");
                CardQuad quad = CardQuad.fromJson(call.getArray("quad"));
                image = images.readSession(session);
                corrected = CardImageProcessor.rectify(image, quad, call.getInt("rotation", 0));
                CardOcrEngine.Result recognition = new CardOcrEngine().recognize(corrected, scanSide(call));
                JSObject response = new JSObject();
                response.put("lines", recognition.linesJson());
                response.put("fullText", recognition.fullText());
                response.put("durationMs", SystemClock.elapsedRealtime() - start);
                result = response;
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (Exception ignored) {
                // Resolve the scan error after releasing all temporary image data.
            } finally {
                if (corrected != null) corrected.recycle();
                if (image != null) image.recycle();
                if (!keep && session != null) images.discard(session);
                images.cleanStale(keep ? session : null);
            }
            if (result != null) call.resolve(result);
            else call.reject("图片识别失败或扫描会话已过期，请重新扫描");
        });
    }

    @PluginMethod
    public void discardCardScan(PluginCall call) {
        scanExecutor.execute(() -> {
            String session = call.getString("sessionId");
            // A malformed ID must never be interpreted as a request to clear the whole cache.
            boolean valid = session != null || !call.hasOption("sessionId");
            JSObject result = new JSObject();
            result.put("cleared", valid && new CardImageProcessor(getContext()).discard(session));
            call.resolve(result);
        });
    }

    private boolean reserveScanPicker(PluginCall call) {
        if (pendingScanPicker.compareAndSet(null, call)) return true;
        resolveScanError(call, "已有图片选择操作正在进行");
        return false;
    }

    private PluginCall finishScanPicker(PluginCall restoredCall) {
        PluginCall localCall = pendingScanPicker.getAndSet(null);
        return localCall != null ? localCall : restoredCall;
    }

    private static String scanSide(PluginCall call) {
        return CardScanActivity.normalizeSide(call.getString("side"));
    }

    private static JSObject scanCaptureResponse(String session, Bitmap image, JSONArray quad,
                                                boolean detected, String side, String source) throws Exception {
        JSObject response = new JSObject();
        response.put("sessionId", session);
        response.put("imageDataUrl", CardImageProcessor.previewDataUrl(image));
        response.put("width", image.getWidth());
        response.put("height", image.getHeight());
        response.put("quad", quad);
        response.put("quadDetected", detected);
        response.put("side", side);
        response.put("source", source);
        return response;
    }

    private static void resolveScanFlag(PluginCall call, String flag) {
        JSObject response = new JSObject();
        response.put(flag, true);
        call.resolve(response);
    }

    private static void resolveScanError(PluginCall call, String error) {
        JSObject response = new JSObject();
        response.put("error", error);
        call.resolve(response);
    }

    @Override
    protected void handleOnDestroy() {
        scanExecutor.shutdown();
        super.handleOnDestroy();
    }
}
