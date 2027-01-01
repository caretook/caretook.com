package com.caretook.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.mlkit.common.sdkinternal.MlKitContext
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

/** Reads a made-up label drawn here. In order: the first says nothing of Google's has started before a scan. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class LabelReaderTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val label = listOf("LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH", "ONCE DAILY", "QTY: 30")

    private fun drawOn(canvas: Canvas, size: Float) {
        val pen = Paint().apply { color = Color.BLACK; textSize = size; isAntiAlias = true }
        canvas.drawColor(Color.WHITE)
        label.forEachIndexed { i, line -> canvas.drawText(line, size, size * 2 * (i + 1), pen) }
    }

    private fun picture(): ByteArray {
        val drawn = Bitmap.createBitmap(1000, 500, Bitmap.Config.ARGB_8888)
        drawOn(Canvas(drawn), 44f)
        return ByteArrayOutputStream().also { drawn.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()
    }

    private fun pdf(pages: Int): ByteArray {
        val document = PdfDocument()
        repeat(pages) { i ->
            val page = document.startPage(PdfDocument.PageInfo.Builder(612, 792, i + 1).create())
            drawOn(page.canvas, 16f)
            document.finishPage(page)
        }
        return ByteArrayOutputStream().also { document.writeTo(it) }.toByteArray().also { document.close() }
    }

    @Test
    fun a_openingTheAppStartsNoReader() {
        ActivityScenario.launch(MainActivity::class.java).use {
            assertThrows(IllegalStateException::class.java) { MlKitContext.getInstance() }
        }
    }

    @Test
    fun b_aPictureGivesItsLinesInTheirPlaces() {
        LabelReader(context).use { reader ->
            val read = reader.readPicture(picture())!!
            assertEquals(label, read.lines.map { it.text })
            assertTrue(read.lines.zipWithNext().all { (one, next) -> one.box.bottom <= next.box.top + 10 })
            assertNull(reader.readPicture(byteArrayOf(1, 2, 3)))
        }
    }

    private fun LabelReader.pages(bytes: ByteArray, from: Int, to: Int, stopped: () -> Boolean = { false }) =
        readPdf(bytes, from, to, {}, stopped)

    @Test
    fun c_aPdfGivesTheLinesOfItsFirstPages() {
        LabelReader(context).use { reader ->
            val read = reader.pages(pdf(3), 0, 2)
            assertEquals(3, read.pages)
            assertEquals(2, read.pagesRead)
            assertEquals(label + label, read.page.lines.map { it.text })
            assertThrows(Exception::class.java) { reader.pages(byteArrayOf(1, 2, 3), 0, 2) }
        }
    }

    @Test
    fun d_aStopKeepsThePagesReadBeforeIt() {
        LabelReader(context).use { reader ->
            val read = reader.pages(pdf(4), 1, 4) { true }
            assertEquals(1, read.pagesRead)
            assertEquals(label, read.page.lines.map { it.text })
        }
    }
}
