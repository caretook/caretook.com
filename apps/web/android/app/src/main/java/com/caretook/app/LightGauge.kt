package com.caretook.app

import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Preview
import kotlin.math.log2

/**
 * How dark it is before one bound camera, from how it exposes: whether a light nobody chose is needed. In the numbers
 * the iPhone's LightGauge.swift uses, since one setting limits both (`scanLight.ts`): the exposure value at ISO 100.
 */
class LightGauge {
    /** The camera has settled on how bright it is. */
    @Volatile var settled = false
        private set

    /** None until then, and none from a camera that doesn't tell how it exposes. */
    @Volatile var brightness: Float? = null
        private set

    @OptIn(ExperimentalCamera2Interop::class)
    fun on(preview: Preview.Builder): Preview.Builder {
        Camera2Interop.Extender(preview).setSessionCaptureCallback(object : CameraCaptureSession.CaptureCallback() {
            override fun onCaptureCompleted(
                session: CameraCaptureSession,
                request: CaptureRequest,
                result: TotalCaptureResult,
            ) = look(result)
        })
        return preview
    }

    private fun look(result: CaptureResult) {
        val exposing = result.get(CaptureResult.CONTROL_AE_STATE)
        settled = exposing != CaptureResult.CONTROL_AE_STATE_SEARCHING &&
            exposing != CaptureResult.CONTROL_AE_STATE_PRECAPTURE &&
            exposing != CaptureResult.CONTROL_AE_STATE_INACTIVE
        // On its way from a start in the middle, a dark room's exposure still reads as a bright one's.
        if (settled) brightness = exposure(result)
    }

    private fun exposure(result: CaptureResult): Float? {
        val seconds = (result.get(CaptureResult.SENSOR_EXPOSURE_TIME) ?: return null) / 1e9f
        val iso = (result.get(CaptureResult.SENSOR_SENSITIVITY) ?: return null).toFloat()
        val lens = result.get(CaptureResult.LENS_APERTURE) ?: return null
        val boost = (result.get(CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST) ?: 100) / 100f
        return (log2(lens * lens / seconds) - log2(iso * boost / 100)).takeIf { it.isFinite() }
    }
}
