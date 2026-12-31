package com.caretook.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsException
import com.google.android.play.agesignals.AgeSignalsManager
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus

/**
 * The person's age group, as Google Play shares it (lib/native/ageSignal.ts), with Play's own question where it has
 * one. It answers with bounds or a word, and never decides, keeps, rejects or logs: the web part does the rest. The
 * iPhone's is AgeSignal.swift. An app Play didn't install always gets an error, so `failed`.
 */
@CapacitorPlugin(name = "AgeSignal")
class AgeSignalPlugin : Plugin() {
    @PluginMethod
    fun canAsk(call: PluginCall) = call.resolve(JSObject().put("can", true))

    /**
     * `lower` and `upper` (each only where Play gives one), `declined`, or `failed`, with `why`: what broke, nothing
     * of the person. None where Play hasn't verified them yet.
     */
    @PluginMethod
    fun ask(call: PluginCall) = activity.runOnUiThread {
        try {
            val manager = AgeSignalsManagerFactory.create(context)
            val access = AgeSignalsAccessRequest.builder().setActivity(activity).build()
            manager.requestAgeSignalsAccess(access).addOnCompleteListener { asked ->
                if (!asked.isSuccessful) return@addOnCompleteListener call.fail(asked.exception)
                when (asked.result?.ageSignalsStatus()) {
                    AgeSignalsStatus.SHARED -> read(manager, call)
                    AgeSignalsStatus.NOT_SHARED -> call.say("declined")
                    // Not verified yet: nothing broke.
                    AgeSignalsStatus.VERIFICATION_REQUIRED -> call.say("failed")
                    else -> call.fail(null)
                }
            }
        } catch (error: Exception) {
            call.fail(error)
        }
    }

    private fun read(manager: AgeSignalsManager, call: PluginCall) {
        try {
            manager.checkAgeSignals(AgeSignalsRequest.builder().build()).addOnCompleteListener { checked ->
                if (!checked.isSuccessful) return@addOnCompleteListener call.fail(checked.exception)
                val signals = checked.result ?: return@addOnCompleteListener call.fail(null)
                val bounds = JSObject()
                signals.ageLower()?.let { bounds.put("lower", it) }
                signals.ageUpper()?.let { bounds.put("upper", it) }
                call.resolve(bounds)
            }
        } catch (error: Exception) {
            call.fail(error)
        }
    }

    /** Google's own error number, or the kind of error. */
    private fun PluginCall.fail(error: Exception?) {
        val why = (error as? AgeSignalsException)?.errorCode?.toString() ?: error?.javaClass?.name ?: "unknown answer"
        resolve(JSObject().put("failed", true).put("why", why))
    }

    private fun PluginCall.say(word: String) = resolve(JSObject().put(word, true))
}
