package com.cardmanager.app.scan;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.Comparator;

public final class CardQuad {
    public static final double CARD_RATIO = 1.586;

    public static final class Point {
        public final double x;
        public final double y;

        public Point(double x, double y) {
            if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) {
                throw new IllegalArgumentException("Card coordinates must be within [0, 1]");
            }
            this.x = x;
            this.y = y;
        }
    }

    private final Point[] points;

    public CardQuad(Point... vertices) {
        if (vertices.length != 4) {
            throw new IllegalArgumentException("A card outline needs four vertices");
        }
        Point[] sorted = vertices.clone();
        double centerX = 0;
        double centerY = 0;
        for (Point point : sorted) {
            centerX += point.x / 4;
            centerY += point.y / 4;
        }
        final double x = centerX;
        final double y = centerY;
        Arrays.sort(sorted, Comparator.comparingDouble(point -> Math.atan2(point.y - y, point.x - x)));

        int topLeft = 0;
        for (int i = 1; i < 4; i++) {
            Point candidate = sorted[i];
            Point current = sorted[topLeft];
            double difference = candidate.x + candidate.y - current.x - current.y;
            if (difference < -1e-9 || Math.abs(difference) <= 1e-9 && candidate.y < current.y) {
                topLeft = i;
            }
        }
        points = new Point[4];
        for (int i = 0; i < 4; i++) {
            points[i] = sorted[(topLeft + i) % 4];
        }
        if (!isConvex() || area() < 0.0001) {
            throw new IllegalArgumentException("The card outline must be a convex quadrilateral");
        }
    }

    public Point point(int index) {
        return points[index];
    }

    public boolean isConvex() {
        for (int i = 0; i < 4; i++) {
            Point a = points[i];
            Point b = points[(i + 1) % 4];
            Point c = points[(i + 2) % 4];
            double turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            if (turn <= 1e-8) return false;
        }
        return true;
    }

    public double area() {
        double twiceArea = 0;
        for (int i = 0; i < 4; i++) {
            Point a = points[i];
            Point b = points[(i + 1) % 4];
            twiceArea += a.x * b.y - b.x * a.y;
        }
        return twiceArea / 2;
    }

    public double aspectRatio(int width, int height) {
        double horizontal = distance(points[0], points[1], width, height)
                + distance(points[3], points[2], width, height);
        double vertical = distance(points[0], points[3], width, height)
                + distance(points[1], points[2], width, height);
        return horizontal / vertical;
    }

    public CardQuad interpolate(CardQuad target, double weight) {
        Point[] blended = new Point[4];
        for (int i = 0; i < 4; i++) {
            Point a = points[i];
            Point b = target.points[i];
            blended[i] = new Point(a.x * (1 - weight) + b.x * weight, a.y * (1 - weight) + b.y * weight);
        }
        return new CardQuad(blended);
    }

    public double maxDistance(CardQuad other) {
        double maximum = 0;
        for (int i = 0; i < 4; i++) {
            maximum = Math.max(maximum, distance(points[i], other.points[i], 1, 1));
        }
        return maximum;
    }

    public JSONArray toJson() throws JSONException {
        JSONArray result = new JSONArray();
        for (Point point : points) {
            JSONObject vertex = new JSONObject();
            vertex.put("x", point.x);
            vertex.put("y", point.y);
            result.put(vertex);
        }
        return result;
    }

    public static CardQuad fromJson(JSONArray vertices) throws JSONException {
        if (vertices == null || vertices.length() != 4) {
            throw new IllegalArgumentException("A card outline needs four vertices");
        }
        Point[] points = new Point[4];
        for (int i = 0; i < points.length; i++) {
            JSONObject vertex = vertices.getJSONObject(i);
            points[i] = new Point(vertex.getDouble("x"), vertex.getDouble("y"));
        }
        return new CardQuad(points);
    }

    public static CardQuad centered(int width, int height) {
        double cardWidth = Math.min(width * 0.86, height * 0.8 * CARD_RATIO);
        double halfWidth = cardWidth / width / 2;
        double halfHeight = cardWidth / CARD_RATIO / height / 2;
        return new CardQuad(
                new Point(0.5 - halfWidth, 0.5 - halfHeight),
                new Point(0.5 + halfWidth, 0.5 - halfHeight),
                new Point(0.5 + halfWidth, 0.5 + halfHeight),
                new Point(0.5 - halfWidth, 0.5 + halfHeight));
    }

    private static double distance(Point a, Point b, int width, int height) {
        return Math.hypot((b.x - a.x) * width, (b.y - a.y) * height);
    }
}
