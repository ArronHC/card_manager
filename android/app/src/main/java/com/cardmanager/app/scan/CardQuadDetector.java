package com.cardmanager.app.scan;

import android.graphics.Bitmap;
import android.graphics.Rect;

import androidx.camera.core.ImageProxy;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

public final class CardQuadDetector {
    private static final int LONG_EDGE = 320;
    private static final double MIN_AREA = 0.10;
    private static final double MAX_AREA = 0.90;
    private static final double MAX_CORNER_COSINE = Math.cos(Math.toRadians(50));

    public static final class Result {
        public final CardQuad quad;
        public final boolean detected;

        Result(CardQuad quad, boolean detected) {
            this.quad = quad;
            this.detected = detected;
        }
    }

    public Result detect(ImageProxy image) {
        Rect crop = image.getCropRect();
        ImageProxy.PlaneProxy plane = image.getPlanes()[0];
        ByteBuffer buffer = plane.getBuffer();
        int rowStride = plane.getRowStride();
        int pixelStride = plane.getPixelStride();
        int rotation = image.getImageInfo().getRotationDegrees();
        int cropWidth = crop.width();
        int cropHeight = crop.height();
        boolean sideways = rotation == 90 || rotation == 270;
        int width = sideways ? cropHeight : cropWidth;
        int height = sideways ? cropWidth : cropHeight;
        Grid grid = new Grid(width, height);
        int offset = buffer.position();
        for (int y = 0; y < grid.height; y++) {
            int displayY = y * height / grid.height;
            for (int x = 0; x < grid.width; x++) {
                int displayX = x * width / grid.width;
                int sourceX = displayX;
                int sourceY = displayY;
                switch (rotation) {
                    case 90:
                        sourceX = displayY;
                        sourceY = cropHeight - 1 - displayX;
                        break;
                    case 180:
                        sourceX = cropWidth - 1 - displayX;
                        sourceY = cropHeight - 1 - displayY;
                        break;
                    case 270:
                        sourceX = cropWidth - 1 - displayY;
                        sourceY = displayX;
                        break;
                }
                grid.pixels[y * grid.width + x] = buffer.get(offset
                        + (crop.top + sourceY) * rowStride + (crop.left + sourceX) * pixelStride) & 255;
            }
        }
        return detectGrid(grid.pixels, grid.width, grid.height);
    }

    public Result detect(Bitmap bitmap) {
        Grid grid = new Grid(bitmap.getWidth(), bitmap.getHeight());
        Bitmap reduced = Bitmap.createScaledBitmap(bitmap, grid.width, grid.height, true);
        try {
            reduced.getPixels(grid.pixels, 0, grid.width, 0, 0, grid.width, grid.height);
        } finally {
            if (reduced != bitmap) reduced.recycle();
        }
        for (int i = 0; i < grid.pixels.length; i++) {
            int color = grid.pixels[i];
            grid.pixels[i] = (77 * ((color >> 16) & 255) + 150 * ((color >> 8) & 255)
                    + 29 * (color & 255)) >> 8;
        }
        return detectGrid(grid.pixels, grid.width, grid.height);
    }

    // Kept independent of Android image classes so the same search can be tested with synthetic luma.
    Result detectGrid(int[] luma, int width, int height) {
        CardQuad fallback = CardQuad.centered(width, height);
        if (width < 16 || height < 16) return new Result(fallback, false);

        Gradients gradients = new Gradients(blur(luma, width, height), width, height);
        if (gradients.threshold == 0) return new Result(fallback, false);

        Candidate best = null;
        // A lower pass reconnects faint sides while the higher pass can isolate the card from texture.
        for (int threshold : new int[]{gradients.threshold, Math.max(32, gradients.threshold * 2 / 3)}) {
            Candidate candidate = findContours(gradients, threshold, width, height);
            if (candidate != null && (best == null || candidate.score > best.score)) best = candidate;
        }
        return best == null ? new Result(fallback, false) : new Result(best.quad, true);
    }

    private static int[] blur(int[] luma, int width, int height) {
        int[] result = luma.clone();
        for (int y = 1; y < height - 1; y++) {
            for (int x = 1; x < width - 1; x++) {
                int i = y * width + x;
                result[i] = (luma[i - width - 1] + 2 * luma[i - width] + luma[i - width + 1]
                        + 2 * luma[i - 1] + 4 * luma[i] + 2 * luma[i + 1]
                        + luma[i + width - 1] + 2 * luma[i + width] + luma[i + width + 1]) / 16;
            }
        }
        return result;
    }

    private static Candidate findContours(Gradients gradients, int threshold, int width, int height) {
        int size = width * height;
        boolean[] visited = new boolean[size];
        int[] queue = new int[size];
        int[] left = new int[height];
        int[] right = new int[height];
        Candidate best = null;
        for (int seed = 0; seed < size; seed++) {
            if (visited[seed] || gradients.magnitude[seed] < threshold) continue;
            Arrays.fill(left, width);
            Arrays.fill(right, -1);
            int head = 0;
            int tail = 1;
            queue[0] = seed;
            visited[seed] = true;
            while (head < tail) {
                int current = queue[head++];
                int x = current % width;
                int y = current / width;
                left[y] = Math.min(left[y], x);
                right[y] = Math.max(right[y], x);
                // Allow a one-pixel gap between edge fragments without expanding the contour.
                for (int dy = -2; dy <= 2; dy++) {
                    for (int dx = -2; dx <= 2; dx++) {
                        int nx = x + dx;
                        int ny = y + dy;
                        if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) continue;
                        int next = ny * width + nx;
                        if (!visited[next] && gradients.magnitude[next] >= threshold) {
                            visited[next] = true;
                            queue[tail++] = next;
                        }
                    }
                }
            }
            if (tail < (width + height) / 6) continue;

            List<Integer> extremes = new ArrayList<>();
            for (int y = 0; y < height; y++) {
                if (right[y] < 0) continue;
                extremes.add(y * width + left[y]);
                if (left[y] != right[y]) extremes.add(y * width + right[y]);
            }
            List<Integer> hull = convexHull(extremes, width);
            if (hull.size() < 4) continue;
            double hullArea = area(hull, width);
            if (hullArea < width * height * MIN_AREA || hullArea > width * height * 0.97) continue;
            simplifyToQuad(hull, width);
            if (area(hull, width) < hullArea * 0.78) continue;
            Candidate candidate = score(hull, gradients, threshold, width, height);
            if (candidate != null && (best == null || candidate.score > best.score)) best = candidate;
        }
        return best;
    }

    private static List<Integer> convexHull(List<Integer> points, int width) {
        points.sort((a, b) -> {
            int byColumn = Integer.compare(a % width, b % width);
            return byColumn != 0 ? byColumn : Integer.compare(a / width, b / width);
        });
        List<Integer> lower = new ArrayList<>();
        List<Integer> upper = new ArrayList<>();
        for (int point : points) appendHull(lower, point, width);
        Collections.reverse(points);
        for (int point : points) appendHull(upper, point, width);
        if (lower.size() > 1 && upper.size() > 1) {
            lower.remove(lower.size() - 1);
            upper.remove(upper.size() - 1);
            lower.addAll(upper);
        }
        return lower;
    }

    private static void appendHull(List<Integer> hull, int point, int width) {
        while (hull.size() >= 2
                && cross(hull.get(hull.size() - 2), hull.get(hull.size() - 1), point, width) <= 0) {
            hull.remove(hull.size() - 1);
        }
        hull.add(point);
    }

    private static void simplifyToQuad(List<Integer> hull, int width) {
        while (hull.size() > 4) {
            int remove = 0;
            int smallest = Integer.MAX_VALUE;
            for (int i = 0; i < hull.size(); i++) {
                int previous = hull.get((i + hull.size() - 1) % hull.size());
                int next = hull.get((i + 1) % hull.size());
                int lostArea = Math.abs(cross(previous, hull.get(i), next, width));
                if (lostArea < smallest) {
                    smallest = lostArea;
                    remove = i;
                }
            }
            hull.remove(remove);
        }
    }

    private static Candidate score(List<Integer> hull, Gradients gradients, int threshold, int width, int height) {
        double normalizedArea = area(hull, width) / (width * height);
        if (normalizedArea < MIN_AREA || normalizedArea > MAX_AREA) return null;
        CardQuad.Point[] points = new CardQuad.Point[4];
        double cornerPenalty = 0;
        double edgeSupport = 0;
        for (int i = 0; i < 4; i++) {
            int a = hull.get(i);
            int b = hull.get((i + 1) % 4);
            int previous = hull.get((i + 3) % 4);
            int ax = a % width;
            int ay = a / width;
            int dx = b % width - ax;
            int dy = b / width - ay;
            int px = previous % width - ax;
            int py = previous / width - ay;
            double cosine = Math.abs((dx * px + dy * py) / (Math.hypot(dx, dy) * Math.hypot(px, py)));
            if (cosine > MAX_CORNER_COSINE) return null;
            cornerPenalty += cosine;
            double support = edgeSupport(gradients, threshold, width, height, ax, ay, dx, dy);
            if (support < 0.36) return null;
            edgeSupport += support;
            points[i] = new CardQuad.Point(ax / (double) (width - 1), ay / (double) (height - 1));
        }
        CardQuad quad = new CardQuad(points);
        double ratio = quad.aspectRatio(width, height);
        double ratioError = Math.abs(Math.log(Math.max(ratio, 1 / ratio) / CardQuad.CARD_RATIO));
        if (ratioError > 0.57) return null;
        double centerX = (points[0].x + points[1].x + points[2].x + points[3].x) / 4;
        double centerY = (points[0].y + points[1].y + points[2].y + points[3].y) / 4;
        double centerPenalty = Math.hypot(centerX - 0.5, centerY - 0.5);
        double score = edgeSupport / 4 * 2 + Math.sqrt(normalizedArea)
                - ratioError * 1.5 - cornerPenalty * 0.18 - centerPenalty * 0.5;
        return score >= 1.05 ? new Candidate(quad, score) : null;
    }

    private static double edgeSupport(Gradients g, int threshold, int width, int height,
                                      int x, int y, int dx, int dy) {
        double length = Math.hypot(dx, dy);
        double normalX = -dy / length;
        double normalY = dx / length;
        int samples = Math.max(8, (int) length / 4);
        double support = 0;
        for (int i = 1; i <= samples; i++) {
            double along = i / (samples + 1.0);
            double best = 0;
            for (int offset = -4; offset <= 4; offset++) {
                int sx = (int) Math.round(x + dx * along + normalX * offset);
                int sy = (int) Math.round(y + dy * along + normalY * offset);
                if (sx <= 0 || sx >= width - 1 || sy <= 0 || sy >= height - 1) continue;
                int index = sy * width + sx;
                double normalGradient = Math.abs(g.x[index] * normalX + g.y[index] * normalY);
                if (normalGradient >= threshold * 0.8) {
                    best = Math.max(best, 0.65 + 0.35 * Math.min(1, normalGradient / (threshold * 2)));
                }
            }
            support += best;
        }
        return support / samples;
    }

    private static int cross(int a, int b, int c, int width) {
        return (b % width - a % width) * (c / width - a / width)
                - (b / width - a / width) * (c % width - a % width);
    }

    private static double area(List<Integer> points, int width) {
        int sum = 0;
        for (int i = 0; i < points.size(); i++) {
            int a = points.get(i);
            int b = points.get((i + 1) % points.size());
            sum += a % width * (b / width) - b % width * (a / width);
        }
        return Math.abs(sum) / 2.0;
    }

    private static final class Grid {
        final int width;
        final int height;
        final int[] pixels;

        Grid(int sourceWidth, int sourceHeight) {
            double scale = Math.min(1, LONG_EDGE / (double) Math.max(sourceWidth, sourceHeight));
            width = Math.max(1, (int) Math.round(sourceWidth * scale));
            height = Math.max(1, (int) Math.round(sourceHeight * scale));
            pixels = new int[width * height];
        }
    }

    private static final class Gradients {
        final int[] x;
        final int[] y;
        final int[] magnitude;
        final int threshold;

        Gradients(int[] pixels, int width, int height) {
            x = new int[pixels.length];
            y = new int[pixels.length];
            magnitude = new int[pixels.length];
            int[] histogram = new int[2041];
            int edgeCount = 0;
            for (int row = 1; row < height - 1; row++) {
                for (int column = 1; column < width - 1; column++) {
                    int i = row * width + column;
                    int top = i - width;
                    int bottom = i + width;
                    x[i] = pixels[top + 1] + 2 * pixels[i + 1] + pixels[bottom + 1]
                            - pixels[top - 1] - 2 * pixels[i - 1] - pixels[bottom - 1];
                    y[i] = pixels[bottom - 1] + 2 * pixels[bottom] + pixels[bottom + 1]
                            - pixels[top - 1] - 2 * pixels[top] - pixels[top + 1];
                    magnitude[i] = Math.abs(x[i]) + Math.abs(y[i]);
                    if (magnitude[i] >= 32) {
                        histogram[magnitude[i]]++;
                        edgeCount++;
                    }
                }
            }

            int percentile = 0;
            int accumulated = 0;
            if (edgeCount > 0) {
                for (int i = 32; i < histogram.length; i++) {
                    accumulated += histogram[i];
                    if (accumulated * 5 >= edgeCount * 4) {
                        percentile = i;
                        break;
                    }
                }
            }
            threshold = percentile == 0 ? 0 : Math.max(42, percentile / 2);
        }
    }

    private static final class Candidate {
        final CardQuad quad;
        final double score;

        Candidate(CardQuad quad, double score) {
            this.quad = quad;
            this.score = score;
        }
    }
}
