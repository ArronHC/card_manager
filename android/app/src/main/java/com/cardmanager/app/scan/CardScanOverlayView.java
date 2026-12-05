package com.cardmanager.app.scan;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PathMeasure;
import android.util.AttributeSet;
import android.view.View;

public final class CardScanOverlayView extends View {
    private static final int TRACKING_COLOR = Color.rgb(98, 242, 168);

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path outline = new Path();
    private final Path shade = new Path();
    private final Path corners = new Path();
    private final Path progressPath = new Path();
    private final PathMeasure measure = new PathMeasure();
    private final float[] x = new float[4];
    private final float[] y = new float[4];
    private final float density;

    private CardQuad displayed;
    private boolean detected;
    private float progress;
    private ValueAnimator animation;

    public CardScanOverlayView(Context context, AttributeSet attrs) {
        super(context, attrs);
        density = getResources().getDisplayMetrics().density;
    }

    public void update(CardQuad quad, boolean locked, float stableProgress) {
        boolean previouslyDetected = detected;
        detected = locked;
        progress = stableProgress;
        if (animation != null) animation.cancel();
        if (quad == null || displayed == null || !previouslyDetected
                || displayed.maxDistance(quad) > 0.15 || displayed.maxDistance(quad) < 0.002) {
            displayed = quad;
            invalidate();
            return;
        }
        CardQuad start = displayed;
        animation = ValueAnimator.ofFloat(0, 1);
        animation.setDuration(105);
        animation.addUpdateListener(valueAnimator -> {
            displayed = start.interpolate(quad, ((Float) valueAnimator.getAnimatedValue()).doubleValue());
            invalidate();
        });
        animation.start();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (getWidth() == 0 || getHeight() == 0) return;
        CardQuad quad = displayed == null ? CardQuad.centered(getWidth(), getHeight()) : displayed;
        outline.rewind();
        for (int i = 0; i < 4; i++) {
            x[i] = (float) (quad.point(i).x * getWidth());
            y[i] = (float) (quad.point(i).y * getHeight());
            if (i == 0) outline.moveTo(x[i], y[i]);
            else outline.lineTo(x[i], y[i]);
        }
        outline.close();

        shade.rewind();
        shade.setFillType(Path.FillType.EVEN_ODD);
        shade.addRect(0, 0, getWidth(), getHeight(), Path.Direction.CW);
        shade.addPath(outline);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x88070D0B);
        canvas.drawPath(shade, paint);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeWidth(1.5f * density);
        paint.setColor(detected ? 0xB062F2A8 : 0xA0FFFFFF);
        canvas.drawPath(outline, paint);

        corners.rewind();
        for (int i = 0; i < 4; i++) {
            int previous = (i + 3) % 4;
            int next = (i + 1) % 4;
            float reach = 23 * density;
            float prevWeight = Math.min(0.35f, reach / (float) Math.hypot(x[previous] - x[i], y[previous] - y[i]));
            float nextWeight = Math.min(0.35f, reach / (float) Math.hypot(x[next] - x[i], y[next] - y[i]));
            corners.moveTo(x[i] + (x[previous] - x[i]) * prevWeight, y[i] + (y[previous] - y[i]) * prevWeight);
            corners.lineTo(x[i], y[i]);
            corners.lineTo(x[i] + (x[next] - x[i]) * nextWeight, y[i] + (y[next] - y[i]) * nextWeight);
        }
        paint.setStrokeWidth(4 * density);
        paint.setColor(detected ? TRACKING_COLOR : Color.WHITE);
        canvas.drawPath(corners, paint);

        if (detected && progress > 0) {
            progressPath.rewind();
            measure.setPath(outline, true);
            measure.getSegment(0, measure.getLength() * progress, progressPath, true);
            canvas.drawPath(progressPath, paint);
        }
    }

    @Override
    protected void onDetachedFromWindow() {
        if (animation != null) animation.cancel();
        super.onDetachedFromWindow();
    }
}
