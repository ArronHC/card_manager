package com.cardmanager.app.scan;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Surface;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.TextView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.widget.SwitchCompat;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.CameraState;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.TorchState;
import androidx.camera.core.UseCaseGroup;
import androidx.camera.core.ViewPort;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.cardmanager.app.R;
import com.google.common.util.concurrent.ListenableFuture;

import java.io.IOException;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class CardScanActivity extends AppCompatActivity {
    public static final String EXTRA_SIDE = "side";
    public static final String EXTRA_SECURE = "screenSecurity";
    public static final String EXTRA_AUTO_CAPTURE = "autoCapture";
    public static final String EXTRA_FALLBACK = "fallbackToGallery";
    public static final String EXTRA_SESSION_ID = "sessionId";
    public static final String EXTRA_QUAD = "quad";
    public static final String EXTRA_QUAD_DETECTED = "quadDetected";
    public static final String EXTRA_WIDTH = "width";
    public static final String EXTRA_HEIGHT = "height";
    public static final String EXTRA_SOURCE = "source";

    private static final long FRAME_INTERVAL_MS = 90;
    private static final long MAX_FRAME_GAP_MS = 360;
    private static final long STABLE_DURATION_MS = 640;
    private static final int STABLE_FRAMES = 6;

    private final ExecutorService analysisExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService photoExecutor = Executors.newSingleThreadExecutor();
    private final CardQuadDetector detector = new CardQuadDetector();
    private PreviewView preview;
    private final ActivityResultLauncher<String> cameraPermission = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(), granted -> {
                if (granted) preview.post(this::startCamera);
                else cameraUnavailable("相机权限未开启，可使用相册选图");
            });

    private CardScanOverlayView overlay;
    private TextView status;
    private ImageButton shutter;
    private Button torch;
    private SwitchCompat autoSwitch;
    private Executor mainExecutor;
    private CardImageProcessor images;
    private ImageAnalysis analysis;
    private ImageCapture capture;
    private boolean cameraReady;
    private boolean capturing;
    private String pendingSession;
    private long lastAnalyzedAt;
    private long trackingResumesAt;

    // Tracking state is confined to the main thread.
    private CardQuad tracked;
    private CardQuad stableAnchor;
    private long stableSince;
    private long lastDetectedAt;
    private int stableFrames;

    public static String normalizeSide(String side) {
        if ("back".equals(side) || "id".equals(side)) return side;
        return "front";
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getIntent().getBooleanExtra(EXTRA_SECURE, false)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_card_scan);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);

        images = new CardImageProcessor(getApplicationContext());
        mainExecutor = ContextCompat.getMainExecutor(this);
        preview = findViewById(R.id.scan_preview);
        preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        preview.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        overlay = findViewById(R.id.scan_overlay);
        status = findViewById(R.id.scan_status);
        shutter = findViewById(R.id.scan_shutter);
        torch = findViewById(R.id.scan_torch);
        autoSwitch = findViewById(R.id.scan_auto_capture);
        autoSwitch.setChecked(getIntent().getBooleanExtra(EXTRA_AUTO_CAPTURE, false));
        autoSwitch.setEnabled(false);
        autoSwitch.setOnCheckedChangeListener((view, checked) -> resetStability());

        setupInsets();
        TextView mode = findViewById(R.id.scan_mode);
        String side = normalizeSide(getIntent().getStringExtra(EXTRA_SIDE));
        mode.setText("back".equals(side) ? "银行卡背面 · 安全码" : "id".equals(side) ? "证件卡" : "银行卡正面");
        findViewById(R.id.scan_close).setOnClickListener(view -> finish());
        findViewById(R.id.scan_gallery).setOnClickListener(view -> {
            Intent result = new Intent().putExtra(EXTRA_FALLBACK, true);
            setResult(RESULT_OK, result);
            finish();
        });
        configureShutter();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            preview.post(this::startCamera);
        } else {
            cameraPermission.launch(Manifest.permission.CAMERA);
        }
    }

    private void setupInsets() {
        View root = findViewById(R.id.scan_root);
        View header = findViewById(R.id.scan_header);
        View footer = findViewById(R.id.scan_footer);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets safe = insets.getInsetsIgnoringVisibility(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets gestures = insets.getInsets(WindowInsetsCompat.Type.mandatorySystemGestures());
            header.setPadding(safe.left, safe.top, safe.right, 0);
            footer.setPadding(safe.left, 0, safe.right, Math.max(safe.bottom, gestures.bottom));
            return insets;
        });
        ViewCompat.requestApplyInsets(root);
    }

    private void configureShutter() {
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.rgb(248, 255, 252));
        circle.setStroke(Math.round(4 * getResources().getDisplayMetrics().density), Color.rgb(88, 184, 130));
        shutter.setBackground(new RippleDrawable(ColorStateList.valueOf(0x5562F2A8), circle, null));
        shutter.setOnClickListener(view -> takePhoto());
        setShutterEnabled(false);
    }

    private void startCamera() {
        if (isFinishing() || isDestroyed()) return;
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            if (isFinishing() || isDestroyed()) return;
            try {
                ProcessCameraProvider provider = future.get();
                boolean back = provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA);
                CameraSelector selector = back ? CameraSelector.DEFAULT_BACK_CAMERA : CameraSelector.DEFAULT_FRONT_CAMERA;
                if (!back && !provider.hasCamera(selector)) {
                    cameraUnavailable("当前设备没有可用相机，可使用相册选图");
                    return;
                }
                ViewPort viewport = preview.getViewPort();
                if (viewport == null) {
                    preview.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
                        @Override
                        public void onLayoutChange(View view, int left, int top, int right, int bottom,
                                                   int oldLeft, int oldTop, int oldRight, int oldBottom) {
                            preview.removeOnLayoutChangeListener(this);
                            startCamera();
                        }
                    });
                    return;
                }
                int rotation = preview.getDisplay() == null ? Surface.ROTATION_0 : preview.getDisplay().getRotation();
                Preview livePreview = new Preview.Builder().setTargetRotation(rotation).build();
                livePreview.setSurfaceProvider(preview.getSurfaceProvider());
                // Keep the front-facing preview in the same orientation as its analysis and saved photo.
                preview.setScaleX(back ? 1 : -1);
                analysis = new ImageAnalysis.Builder().setTargetRotation(rotation)
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
                analysis.setAnalyzer(analysisExecutor, this::analyze);
                capture = new ImageCapture.Builder().setTargetRotation(rotation)
                        .setOutputFormat(ImageCapture.OUTPUT_FORMAT_JPEG)
                        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build();
                UseCaseGroup useCases = new UseCaseGroup.Builder().setViewPort(viewport)
                        .addUseCase(livePreview).addUseCase(analysis).addUseCase(capture).build();
                Camera camera = provider.bindToLifecycle(this, selector, useCases);
                camera.getCameraInfo().getCameraState().observe(this, state -> {
                    boolean wasReady = cameraReady;
                    cameraReady = state.getType() == CameraState.Type.OPEN && state.getError() == null;
                    if (capturing) return;
                    if (state.getError() != null) {
                        cameraUnavailable("相机暂时不可用，可使用相册选图");
                    } else if (cameraReady && !wasReady) {
                        setStatus("将卡片置于框内");
                        setShutterEnabled(true);
                        autoSwitch.setEnabled(true);
                        if (camera.getCameraInfo().hasFlashUnit()) torch.setVisibility(View.VISIBLE);
                    } else if (!cameraReady) {
                        setShutterEnabled(false);
                        resetStability();
                    }
                });
                setupTorch(camera);
            } catch (Exception e) {
                cameraUnavailable("无法打开相机，可使用相册选图");
            }
        }, mainExecutor);
    }

    private void setupTorch(Camera camera) {
        if (!camera.getCameraInfo().hasFlashUnit()) return;
        torch.setVisibility(View.VISIBLE);
        camera.getCameraInfo().getTorchState().observe(this, state -> {
            boolean enabled = state != null && state == TorchState.ON;
            torch.setText(enabled ? "补光开" : "补光关");
            torch.setSelected(enabled);
        });
        torch.setOnClickListener(view -> camera.getCameraControl().enableTorch(!torch.isSelected()));
    }

    private void analyze(ImageProxy image) {
        try {
            long time = SystemClock.elapsedRealtime();
            if (time - lastAnalyzedAt < FRAME_INTERVAL_MS) return;
            lastAnalyzedAt = time;
            CardQuadDetector.Result result = detector.detect(image);
            mainExecutor.execute(() -> updateTracking(result, time));
        } catch (RuntimeException ignored) {
            // An unusable frame can be replaced by the next frame without interrupting the camera.
        } finally {
            image.close();
        }
    }

    private void updateTracking(CardQuadDetector.Result result, long now) {
        if (isFinishing() || isDestroyed() || capturing || !cameraReady || now < trackingResumesAt) return;
        if (!result.detected) {
            tracked = null;
            resetStability();
            overlay.update(null, false, 0);
            setStatus("将卡片置于框内");
            return;
        }

        CardQuad current = result.quad;
        if (tracked == null || tracked.maxDistance(current) > 0.09) tracked = current;
        else tracked = tracked.interpolate(current, 0.38);
        boolean steady = stableAnchor != null && stableAnchor.maxDistance(current) <= 0.03
                && now - lastDetectedAt <= MAX_FRAME_GAP_MS;
        if (!steady) {
            stableAnchor = current;
            stableSince = now;
            stableFrames = 0;
        }
        lastDetectedAt = now;
        stableFrames += 1;
        float progress = (float) Math.min(1, (now - stableSince) / (double) STABLE_DURATION_MS);
        overlay.update(tracked, true, autoSwitch.isChecked() ? progress : 0);
        setStatus(autoSwitch.isChecked() ? "已锁定边框，保持稳定…" : "已锁定边框，可拍摄");
        if (autoSwitch.isChecked() && progress >= 1 && stableFrames >= STABLE_FRAMES) takePhoto();
    }

    private void resetStability() {
        stableAnchor = null;
        stableFrames = 0;
        lastDetectedAt = 0;
    }

    private void takePhoto() {
        if (capture == null || capturing || !shutter.isEnabled() || isFinishing()) return;
        capturing = true;
        setShutterEnabled(false);
        setStatus("正在拍摄…");

        try {
            pendingSession = images.createSession();
            String session = pendingSession;
            // Receive JPEG in memory so CameraX never creates an additional temporary image.
            capture.takePicture(mainExecutor, new ImageCapture.OnImageCapturedCallback() {
                @Override
                public void onCaptureSuccess(@NonNull ImageProxy photo) {
                    if (isFinishing() || isDestroyed()) {
                        photo.close();
                        images.discard(session);
                        return;
                    }
                    setStatus("正在检测照片边框…");
                    photoExecutor.execute(() -> preparePhoto(session, photo));
                }

                @Override
                public void onError(@NonNull ImageCaptureException exception) {
                    captureFailed("拍摄失败，可重试或使用相册选图");
                }
            });
        } catch (RuntimeException | IOException e) {
            captureFailed("无法保存照片，可重试或使用相册选图");
        }
    }

    private void preparePhoto(String session, ImageProxy photo) {
        Bitmap image = null;
        try {
            try (photo) {
                image = CardImageProcessor.readCamera(photo);
            }
            CardQuadDetector.Result result = detector.detect(image);
            images.store(session, image);
            Intent output = new Intent()
                    .putExtra(EXTRA_SESSION_ID, session)
                    .putExtra(EXTRA_WIDTH, image.getWidth())
                    .putExtra(EXTRA_HEIGHT, image.getHeight())
                    .putExtra(EXTRA_QUAD, result.quad.toJson().toString())
                    .putExtra(EXTRA_QUAD_DETECTED, result.detected)
                    .putExtra(EXTRA_SOURCE, "camera");
            mainExecutor.execute(() -> {
                if (isFinishing() || isDestroyed()) {
                    images.discard(session);
                    return;
                }
                pendingSession = null;
                setResult(RESULT_OK, output);
                finish();
            });
        } catch (Exception e) {
            mainExecutor.execute(() -> captureFailed("无法读取照片，可重试或使用相册选图"));
        } finally {
            if (image != null) image.recycle();
        }
    }

    private void captureFailed(String message) {
        if (pendingSession != null) images.discard(pendingSession);
        pendingSession = null;
        capturing = false;
        resetStability();
        if (isFinishing() || isDestroyed()) return;
        // A failed automatic capture should give the user time to read the error and retry.
        autoSwitch.setChecked(false);
        setShutterEnabled(cameraReady);
        trackingResumesAt = SystemClock.elapsedRealtime() + 1500;
        setStatus(message);
    }

    private void cameraUnavailable(String message) {
        cameraReady = false;
        setShutterEnabled(false);
        autoSwitch.setEnabled(false);
        torch.setVisibility(View.GONE);
        tracked = null;
        resetStability();
        overlay.update(null, false, 0);
        setStatus(message);
    }

    private void setShutterEnabled(boolean enabled) {
        shutter.setEnabled(enabled);
        shutter.setAlpha(enabled ? 1 : 0.42f);
    }

    private void setStatus(String message) {
        if (!message.contentEquals(status.getText())) status.setText(message);
    }

    @Override
    protected void onDestroy() {
        if (analysis != null) analysis.clearAnalyzer();
        analysisExecutor.shutdown();
        photoExecutor.shutdown();
        if (pendingSession != null) images.discard(pendingSession);
        pendingSession = null;
        super.onDestroy();
    }
}
