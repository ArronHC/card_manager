package com.cardmanager.app.scan;

import org.junit.Test;

import java.util.Arrays;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class CardQuadAndDetectorTest {
    @Test
    public void sortsVerticesAndMeasuresPixelAspectRatio() {
        CardQuad.Point tl = new CardQuad.Point(0.2, 0.15);
        CardQuad.Point tr = new CardQuad.Point(0.8, 0.15);
        CardQuad.Point br = new CardQuad.Point(0.8, 0.65);
        CardQuad.Point bl = new CardQuad.Point(0.2, 0.65);
        CardQuad quad = new CardQuad(br, tl, bl, tr);

        assertSame(tl, quad.point(0));
        assertSame(tr, quad.point(1));
        assertSame(br, quad.point(2));
        assertSame(bl, quad.point(3));
        assertTrue(quad.isConvex());
        assertEquals(0.30, quad.area(), 0.0001);
        assertEquals(1.8, quad.aspectRatio(300, 200), 0.0001);
    }

    @Test
    public void rejectsInvalidVerticesAndDegenerateQuads() {
        CardQuad.Point tl = new CardQuad.Point(0.1, 0.1);
        CardQuad.Point tr = new CardQuad.Point(0.9, 0.1);
        CardQuad.Point br = new CardQuad.Point(0.9, 0.9);
        CardQuad.Point inside = new CardQuad.Point(0.6, 0.4);
        assertThrows(IllegalArgumentException.class, () -> new CardQuad(tl, tr, br, inside));
        assertThrows(IllegalArgumentException.class, () -> new CardQuad(tl, tr, br, tl));
        assertThrows(IllegalArgumentException.class, () -> new CardQuad(tl, tr, br));
        assertThrows(IllegalArgumentException.class, () -> new CardQuad.Point(1.01, 0.2));
        assertThrows(IllegalArgumentException.class, () -> new CardQuad.Point(Double.NaN, 0.2));
    }

    @Test
    public void detectsHighContrastCardOnPortraitPreview() {
        int[] x = {34, 207, 207, 34};
        int[] y = {102, 102, 211, 211};
        assertDetected(240, 320, x, y, 0.025);
    }

    @Test
    public void detectsPerspectiveAndPortraitCards() {
        assertDetected(320, 240, new int[]{65, 240, 264, 52}, new int[]{78, 43, 160, 194}, 0.035);
        assertDetected(240, 320, new int[]{72, 177, 179, 66}, new int[]{65, 81, 254, 240}, 0.035);
    }

    @Test
    public void returnsCenteredStandardRatioOnBlankOrTinyContour() {
        int width = 180;
        int height = 320;
        CardQuadDetector detector = new CardQuadDetector();
        int[] luma = new int[width * height];
        Arrays.fill(luma, 105);
        CardQuadDetector.Result blank = detector.detectGrid(luma, width, height);
        assertFalse(blank.detected);
        assertEquals(CardQuad.CARD_RATIO, blank.quad.aspectRatio(width, height), 0.0001);
        assertEquals(1, blank.quad.point(0).x + blank.quad.point(2).x, 0.0001);
        assertEquals(1, blank.quad.point(0).y + blank.quad.point(2).y, 0.0001);

        fillPolygon(luma, width, height, new int[]{45, 92, 92, 45}, new int[]{44, 44, 73, 73});
        assertFalse(detector.detectGrid(luma, width, height).detected);
    }

    private static void assertDetected(int width, int height, int[] x, int[] y, double tolerance) {
        int[] luma = new int[width * height];
        Arrays.fill(luma, 35);
        fillPolygon(luma, width, height, x, y);
        CardQuadDetector.Result result = new CardQuadDetector().detectGrid(luma, width, height);
        assertTrue("The card perimeter should be detected", result.detected);
        for (int i = 0; i < 4; i++) {
            assertEquals(x[i] / (double) (width - 1), result.quad.point(i).x, tolerance);
            assertEquals(y[i] / (double) (height - 1), result.quad.point(i).y, tolerance);
        }
    }

    private static void fillPolygon(int[] luma, int width, int height, int[] x, int[] y) {
        for (int row = 0; row < height; row++) {
            for (int column = 0; column < width; column++) {
                boolean inside = true;
                for (int i = 0; i < 4; i++) {
                    int next = (i + 1) % 4;
                    int cross = (x[next] - x[i]) * (row - y[i]) - (y[next] - y[i]) * (column - x[i]);
                    if (cross < 0) {
                        inside = false;
                        break;
                    }
                }
                if (inside) luma[row * width + column] = 210;
            }
        }
    }
}
