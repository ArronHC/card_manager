package com.cardmanager.app.scan;

import android.graphics.Bitmap;
import android.graphics.Rect;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class CardOcrEngine {
    private static final Pattern NUMBER_RUN = Pattern.compile(
            "(?<![A-Za-z0-9])\\d+(?:[\\s-]+\\d+)*(?![A-Za-z0-9])");

    public static final class Result {
        private final List<Line> lines;

        Result(List<Line> lines) {
            this.lines = lines;
        }

        public JSONArray linesJson() throws JSONException {
            JSONArray result = new JSONArray();
            for (Line line : lines) {
                JSONObject item = new JSONObject();
                item.put("text", line.text);
                if (line.box != null) {
                    JSONObject box = new JSONObject();
                    box.put("left", line.box.left);
                    box.put("top", line.box.top);
                    box.put("right", line.box.right);
                    box.put("bottom", line.box.bottom);
                    item.put("box", box);
                }
                result.put(item);
            }
            return result;
        }

        public String fullText() {
            StringBuilder text = new StringBuilder();
            for (Line line : lines) {
                if (text.length() > 0) text.append('\n');
                text.append(line.text);
            }
            return text.toString();
        }
    }

    private static final class Box {
        final double left;
        final double top;
        final double right;
        final double bottom;

        Box(Rect rect, int width, int height) {
            left = normalize(rect.left, width);
            top = normalize(rect.top, height);
            right = normalize(rect.right, width);
            bottom = normalize(rect.bottom, height);
        }

        boolean sameRow(Box other) {
            double overlap = Math.min(bottom, other.bottom) - Math.max(top, other.top);
            return overlap > 0 && overlap >= 0.5 * Math.min(bottom - top, other.bottom - other.top);
        }

        boolean overlapsLine(Box other) {
            double horizontalOverlap = Math.min(right, other.right) - Math.max(left, other.left);
            return sameRow(other) && horizontalOverlap > 0
                    && horizontalOverlap >= 0.6 * Math.min(right - left, other.right - other.left);
        }

        private static double normalize(int position, int extent) {
            return Math.min(1, Math.max(0, position / (double) extent));
        }
    }

    private static final class Line {
        final String text;
        final Box box;

        Line(Text.Line line, int width, int height) {
            text = line.getText().trim();
            Rect bounds = line.getBoundingBox();
            box = bounds == null ? null : new Box(bounds, width, height);
        }
    }

    public Result recognize(Bitmap image, String side) throws InterruptedException, ExecutionException {
        TextRecognizer recognizer = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
        try {
            List<Line> standard = read(recognizer, image);
            if (!"front".equals(side) || containsPan(new Result(standard).fullText())) return new Result(standard);

            Bitmap enhanced = CardImageProcessor.enhance(image);
            try {
                List<Line> second;
                try {
                    second = read(recognizer, enhanced);
                } catch (ExecutionException retryFailed) {
                    if (standard.isEmpty()) throw retryFailed;
                    return new Result(standard);
                }
                boolean improved = containsPan(new Result(second).fullText());
                List<Line> preferred = improved ? second : standard;
                List<Line> additional = improved ? standard : second;
                return new Result(merge(preferred, additional));
            } finally {
                enhanced.recycle();
            }
        } finally {
            recognizer.close();
        }
    }

    private static List<Line> read(TextRecognizer recognizer, Bitmap image)
            throws InterruptedException, ExecutionException {
        Text result = Tasks.await(recognizer.process(InputImage.fromBitmap(image, 0)));
        List<Line> lines = new ArrayList<>();
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line recognized : block.getLines()) {
                Line line = new Line(recognized, image.getWidth(), image.getHeight());
                if (!line.text.isEmpty()) lines.add(line);
            }
        }
        return readingOrder(lines);
    }

    private static boolean containsPan(String text) {
        Matcher matcher = NUMBER_RUN.matcher(text);
        while (matcher.find()) {
            int digits = 0;
            for (int i = matcher.start(); i < matcher.end(); i++) {
                if (Character.isDigit(text.charAt(i))) digits++;
            }
            if (digits >= 13 && digits <= 19) return true;
        }
        return false;
    }

    private static List<Line> merge(List<Line> preferred, List<Line> additional) {
        List<Line> merged = new ArrayList<>(preferred);
        for (Line candidate : additional) {
            boolean duplicate = false;
            for (Line accepted : merged) {
                if (candidate.box != null && accepted.box != null
                        ? candidate.box.overlapsLine(accepted.box)
                        : candidate.text.equalsIgnoreCase(accepted.text)) {
                    duplicate = true;
                    break;
                }
            }
            if (!duplicate) merged.add(candidate);
        }
        return readingOrder(merged);
    }

    private static List<Line> readingOrder(List<Line> lines) {
        lines.sort(Comparator.comparingDouble(line -> line.box == null ? 2 : line.box.top));
        List<Line> ordered = new ArrayList<>(lines.size());
        List<Line> row = new ArrayList<>();
        Box anchor = null;
        for (Line line : lines) {
            if (line.box == null || anchor == null || !anchor.sameRow(line.box)) {
                appendRow(ordered, row);
                anchor = line.box;
            }
            row.add(line);
        }
        appendRow(ordered, row);
        return ordered;
    }

    private static void appendRow(List<Line> ordered, List<Line> row) {
        row.sort(Comparator.comparingDouble(line -> line.box == null ? 2 : line.box.left));
        ordered.addAll(row);
        row.clear();
    }
}
