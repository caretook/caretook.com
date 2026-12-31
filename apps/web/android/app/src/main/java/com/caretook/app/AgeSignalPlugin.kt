package com.caretook.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.play.agesignals.AgeSignalsAccessRequest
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

    /** `lower` and `upper` (each only where Play gives one), `declined`, or `failed`. */
    @PluginMethod
    fun ask(call: PluginCall) = activity.runOnUiThread {
        try {
            val manager = AgeSignalsManagerFactory.create(context)
            val access = AgeSignalsAccessRequest.builder().setActivity(activity).build()
            manager.requestAgeSignalsAccess(access).addOnCompleteListener { asked ->
                when (if (asked.isSuccessful) asked.result?.ageSignalsStatus() else null) {
                    AgeSignalsStatus.SHARED -> read(manager, call)
                    AgeSignalsStatus.NOT_SHARED -> call.say("declined")
                    // Not verified yet (VERIFICATION_REQUIRED), or an error.
                    else -> call.say("failed")
                }
            }
        } catch (_: Exception) {
            call.say("failed")
        }
    }

    private fun read(manager: AgeSignalsManager, call: PluginCall) {
        try {
            manager.checkAgeSignals(AgeSignalsRequest.builder().build()).addOnCompleteListener { checked ->
                val signals = (if (checked.isSuccessful) checked.result else null)
                    ?: return@addOnCompleteListener call.say("failed")
                val bounds = JSObject()
                signals.ageLower()?.let { bounds.put("lower", it) }
                signals.ageUpper()?.let { bounds.put("upper", it) }
                call.resolve(bounds)
            }
        } catch (_: Exception) {
            call.say("failed")
        }
    }

    private fun PluginCall.say(word: String) = resolve(JSObject().put(word, true))
}
