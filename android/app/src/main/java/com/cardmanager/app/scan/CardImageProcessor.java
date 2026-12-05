package com.cardmanager.app.scan;

import android.content.ContentResolver;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Rect;
import android.net.Uri;
import android.util.Base64;
import android.util.Base64OutputStream;

import androidx.camera.core.ImageProxy;
import androidx.exifinterface.media.ExifInterface;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.regex.Pattern;

public final class CardImageProcessor {
    private static final int MAX_SOURCE_EDGE = 2048;
    private static final int OUTPUT_LONG_EDGE = 1280;
    private static final int OUTPUT_SHORT_EDGE = 808;
    private static final long MAX_SESSION_AGE_MS = 10 * 60 * 1000L;
    private static final Pattern SESSION_ID = Pattern.compile(
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    private static final Object FILE_LOCK = new Object();

    private final File directory;

    public CardImageProcessor(Context context) {
        directory = new File(context.getCacheDir(), "card_scan");
    }

    public String createSession() throws IOException {
        synchronized (FILE_LOCK) {
            cleanStale(null);
            if (!directory.isDirectory() && !directory.mkdirs()) {
                throw new IOException("Unable to create the scan cache");
            }
            String id = UUID.randomUUID().toString();
            if (!sessionFile(id).createNewFile()) {
                throw new IOException("Unable to create the scan session");
            }
            return id;
        }
    }

    public void store(String sessionId, Bitmap upright) throws IOException {
        File file;
        FileOutputStream output;
        synchronized (FILE_LOCK) {
            file = existingSession(sessionId);
            output = new FileOutputStream(file);
        }
        try (output) {
            if (!upright.compress(Bitmap.CompressFormat.JPEG, 95, output)) {
                throw new IOException("Unable to encode the scan image");
            }
        }
        if (!file.exists()) throw new IOException("The scan session was cleared");
    }

    public Bitmap readSession(String sessionId) throws IOException {
        File file = existingSession(sessionId);
        return decode(() -> new FileInputStream(file));
    }

    public Bitmap readGallery(ContentResolver resolver, Uri uri) throws IOException {
        return decode(() -> resolver.openInputStream(uri));
    }

    public static Bitmap readCamera(ImageProxy capture) throws IOException {
        if (capture.getFormat() != ImageFormat.JPEG) throw new IOException("Unsupported camera format");
        ByteBuffer buffer = capture.getPlanes()[0].getBuffer().duplicate();
        buffer.rewind();
        byte[] jpeg = new byte[buffer.remaining()];
        buffer.get(jpeg);

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length, options);
        setDecodeSample(options);
        Bitmap decoded = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length, options);
        if (decoded == null) throw new IOException("Unable to decode the camera image");

        Bitmap cropped = decoded;
        Bitmap upright = null;
        try {
            Rect crop = capture.getCropRect();
            float scaleX = decoded.getWidth() / (float) capture.getWidth();
            float scaleY = decoded.getHeight() / (float) capture.getHeight();
            int left = Math.round(crop.left * scaleX);
            int top = Math.round(crop.top * scaleY);
            int right = Math.round(crop.right * scaleX);
            int bottom = Math.round(crop.bottom * scaleY);
            Matrix rotation = new Matrix();
            rotation.setRotate(capture.getImageInfo().getRotationDegrees());
            cropped = Bitmap.createBitmap(decoded, left, top, right - left, bottom - top, rotation, true);
            upright = resize(cropped, MAX_SOURCE_EDGE);
            return upright;
        } finally {
            if (decoded != upright) decoded.recycle();
            if (cropped != decoded && cropped != upright) cropped.recycle();
        }
    }

    public boolean discard(String sessionId) {
        synchronized (FILE_LOCK) {
            if (sessionId != null) {
                if (!SESSION_ID.matcher(sessionId).matches()) return false;
                File file = sessionFile(sessionId);
                return !file.exists() || file.delete();
            }
            if (!directory.exists()) return true;
            File[] files = directory.listFiles();
            if (files == null) return false;
            boolean cleared = true;
            for (File file : files) {
                if (!file.delete() && file.exists()) cleared = false;
            }
            return cleared;
        }
    }

    public void cleanStale(String retainedSession) {
        synchronized (FILE_LOCK) {
            File[] files = directory.listFiles();
            if (files == null) return;
            long cutoff = System.currentTimeMillis() - MAX_SESSION_AGE_MS;
            String retainedName = retainedSession == null ? null : retainedSession + ".jpg";
            for (File file : files) {
                if (file.isFile() && !file.getName().equals(retainedName) && file.lastModified() < cutoff) {
                    file.delete();
                }
            }
        }
    }

    public static String previewDataUrl(Bitmap upright) throws IOException {
        Bitmap preview = resize(upright, OUTPUT_LONG_EDGE);
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try {
            try (Base64OutputStream encoded = new Base64OutputStream(bytes, Base64.NO_WRAP)) {
                if (!preview.compress(Bitmap.CompressFormat.JPEG, 82, encoded)) {
                    throw new IOException("Unable to encode the scan preview");
                }
            }
            return "data:image/jpeg;base64," + bytes.toString(StandardCharsets.US_ASCII.name());
        } finally {
            if (preview != upright) preview.recycle();
        }
    }

    public static Bitmap rectify(Bitmap source, CardQuad quad, int rotation) {
        if (rotation != 0 && rotation != 90 && rotation != 180 && rotation != 270) {
            throw new IllegalArgumentException("Unsupported image rotation");
        }
        Bitmap rotated = source;
        if (rotation != 0) {
            Matrix rotationMatrix = new Matrix();
            rotationMatrix.setRotate(rotation);
            rotated = Bitmap.createBitmap(source, 0, 0, source.getWidth(), source.getHeight(), rotationMatrix, true);
        }
        try {
            boolean portrait = quad.aspectRatio(rotated.getWidth(), rotated.getHeight()) < 1;
            int width = portrait ? OUTPUT_SHORT_EDGE : OUTPUT_LONG_EDGE;
            int height = portrait ? OUTPUT_LONG_EDGE : OUTPUT_SHORT_EDGE;
            float[] corners = new float[8];
            for (int i = 0; i < 4; i++) {
                corners[i * 2] = (float) (quad.point(i).x * rotated.getWidth());
                corners[i * 2 + 1] = (float) (quad.point(i).y * rotated.getHeight());
            }
            float[] target = {0, 0, width, 0, width, height, 0, height};
            Matrix perspective = new Matrix();
            if (!perspective.setPolyToPoly(corners, 0, target, 0, 4)) {
                throw new IllegalArgumentException("Unable to correct the card perspective");
            }
            Bitmap result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(result);
            canvas.drawColor(Color.WHITE);
            canvas.drawBitmap(rotated, perspective, new Paint(Paint.FILTER_BITMAP_FLAG));
            return result;
        } finally {
            if (rotated != source) rotated.recycle();
        }
    }

    public static Bitmap enhance(Bitmap source) {
        int width = source.getWidth();
        int height = source.getHeight();
        int[] luma = new int[width * height];
        int[] histogram = new int[256];
        source.getPixels(luma, 0, width, 0, 0, width, height);
        for (int i = 0; i < luma.length; i++) {
            int color = luma[i];
            int value = (77 * Color.red(color) + 150 * Color.green(color) + 29 * Color.blue(color)) >> 8;
            luma[i] = value;
            histogram[value]++;
        }
        int low = percentile(histogram, luma.length * 3 / 100);
        int high = percentile(histogram, luma.length * 97 / 100);
        double gain = Math.min(2.5, 255.0 / Math.max(1, high - low));
        double midpoint = (low + high) / 2.0;
        int[] output = new int[luma.length];
        for (int y = 0; y < height; y++) {
            int above = Math.max(0, y - 1) * width;
            int below = Math.min(height - 1, y + 1) * width;
            int row = y * width;
            for (int x = 0; x < width; x++) {
                int i = row + x;
                int value = luma[i];
                double adjacent = (luma[above + x] + luma[below + x]
                        + luma[row + Math.max(0, x - 1)] + luma[row + Math.min(width - 1, x + 1)]) / 4.0;
                int enhanced = (int) Math.round(128 + (value - midpoint) * gain + (value - adjacent) * 0.75);
                int gray = Math.max(0, Math.min(255, enhanced));
                output[i] = Color.rgb(gray, gray, gray);
            }
        }
        return Bitmap.createBitmap(output, width, height, Bitmap.Config.ARGB_8888);
    }

    private File sessionFile(String sessionId) {
        if (sessionId == null || !SESSION_ID.matcher(sessionId).matches()) {
            throw new IllegalArgumentException("Invalid scan session ID");
        }
        return new File(directory, sessionId + ".jpg");
    }

    private File existingSession(String sessionId) throws IOException {
        File file = sessionFile(sessionId);
        if (!file.isFile()) throw new IOException("The scan session has expired");
        return file;
    }

    private interface StreamSource {
        InputStream open() throws IOException;
    }

    private static Bitmap decode(StreamSource source) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        try (InputStream input = open(source)) {
            BitmapFactory.decodeStream(input, null, options);
        }
        setDecodeSample(options);
        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try (InputStream input = open(source)) {
            orientation = new ExifInterface(input).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
        } catch (IOException ignored) {
            // BitmapFactory can decode some images whose optional Exif metadata is unreadable.
        }
        Bitmap decoded;
        try (InputStream input = open(source)) {
            decoded = BitmapFactory.decodeStream(input, null, options);
        }
        if (decoded == null) throw new IOException("Unable to decode the scan image");
        Bitmap scaled = decoded;
        Bitmap upright = null;
        try {
            scaled = resize(decoded, MAX_SOURCE_EDGE);
            upright = orient(scaled, orientation);
            return upright;
        } finally {
            if (decoded != upright) decoded.recycle();
            if (scaled != decoded && scaled != upright) scaled.recycle();
        }
    }

    private static void setDecodeSample(BitmapFactory.Options options) throws IOException {
        int longEdge = Math.max(options.outWidth, options.outHeight);
        if (options.outWidth <= 0 || options.outHeight <= 0) throw new IOException("Invalid image dimensions");
        options.inSampleSize = 1;
        while (longEdge / options.inSampleSize > MAX_SOURCE_EDGE * 3 / 2) {
            options.inSampleSize *= 2;
        }
        options.inJustDecodeBounds = false;
        options.inPreferredConfig = Bitmap.Config.ARGB_8888;
    }

    private static InputStream open(StreamSource source) throws IOException {
        InputStream input = source.open();
        if (input == null) throw new IOException("Unable to open the scan image");
        return input;
    }

    private static Bitmap resize(Bitmap bitmap, int maximumEdge) {
        int largest = Math.max(bitmap.getWidth(), bitmap.getHeight());
        if (largest <= maximumEdge) return bitmap;
        float scale = maximumEdge / (float) largest;
        return Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * scale)),
                Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
    }

    private static Bitmap orient(Bitmap bitmap, int orientation) {
        Matrix matrix = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.setScale(-1, 1);
                break;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.setRotate(180);
                break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.setScale(1, -1);
                break;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.setScale(-1, 1);
                matrix.postRotate(-90);
                break;
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.setRotate(90);
                break;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.setScale(-1, 1);
                matrix.postRotate(90);
                break;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.setRotate(-90);
                break;
            default:
                return bitmap;
        }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
    }

    private static int percentile(int[] histogram, int target) {
        int count = 0;
        for (int value = 0; value < histogram.length; value++) {
            count += histogram[value];
            if (count >= target) return value;
        }
        return histogram.length - 1;
    }
}
