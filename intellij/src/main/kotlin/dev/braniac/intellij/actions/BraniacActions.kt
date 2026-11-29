package dev.braniac.intellij.actions

import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.DefaultActionGroup
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.ui.popup.JBPopupFactory
import dev.braniac.intellij.BraniacService

abstract class BraniacAction(private val requiresTour: Boolean) : AnAction() {
    override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

    override fun update(e: AnActionEvent) {
        val project = e.project
        e.presentation.isEnabled = project != null &&
            !project.isDisposed &&
            (!requiresTour || BraniacService.getInstance(project).controller.isActive)
    }

    protected fun project(e: AnActionEvent): Project? = e.project?.takeIf { !it.isDisposed }
}

class NextAction : BraniacAction(true) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).controller.next() }
    }
}

class PrevAction : BraniacAction(true) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).controller.prev() }
    }
}

class EndAction : BraniacAction(true) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).controller.end(false) }
    }
}

class AskAction : BraniacAction(false) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).controller.ask() }
    }
}

class GuideAction : BraniacAction(false) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).showGuide() }
    }
}

class EditProfileAction : BraniacAction(false) {
    override fun actionPerformed(e: AnActionEvent) {
        project(e)?.let { BraniacService.getInstance(it).editProfile() }
    }
}

class JumpAction : BraniacAction(true) {
    override fun actionPerformed(e: AnActionEvent) {
        val project = project(e) ?: return
        val service = BraniacService.getInstance(project)
        val choices = service.controller.stepChoices()
        if (choices.isEmpty()) {
            Messages.showInfoMessage(project, "No tour is running.", "Braniac")
            return
        }
        JBPopupFactory.getInstance()
            .createPopupChooserBuilder(choices)
            .setTitle("Braniac: go to a step")
            .setItemChosenCallback { choice -> service.controller.goTo(choice.index) }
            .createPopup()
            .showInBestPositionFor(e.dataContext)
    }
}

class HistoryAction : BraniacAction(false) {
    override fun actionPerformed(e: AnActionEvent) {
        val project = project(e) ?: return
        val service = BraniacService.getInstance(project)
        val choices = service.pastTours()
        if (choices.isEmpty()) {
            Messages.showInfoMessage(project, "No past Braniac tours for this project yet.", "Braniac")
            return
        }
        JBPopupFactory.getInstance()
            .createPopupChooserBuilder(choices)
            .setTitle("Braniac: past tours in this project")
            .setItemChosenCallback { choice -> service.replay(choice.sessionId, choice.tourId) }
            .createPopup()
            .showInBestPositionFor(e.dataContext)
    }
}

class MenuAction : BraniacAction(false) {
    override fun actionPerformed(e: AnActionEvent) {
        val project = project(e) ?: return
        val service = BraniacService.getInstance(project)
        val group = DefaultActionGroup()
        val manager = ActionManager.getInstance()
        for (id in listOf(
            "braniac.tour.guide",
            "braniac.tour.next",
            "braniac.tour.prev",
            "braniac.tour.jump",
            "braniac.tour.ask",
            "braniac.history",
            "braniac.profile.edit",
        )) {
            manager.getAction(id)?.let { group.add(it) }
        }
        if (service.controller.isActive) {
            group.addSeparator()
            manager.getAction("braniac.tour.end")?.let { group.add(it) }
        }
        JBPopupFactory.getInstance()
            .createActionGroupPopup(
                "Braniac",
                group,
                e.dataContext,
                JBPopupFactory.ActionSelectionAid.SPEEDSEARCH,
                true,
            )
            .showInBestPositionFor(e.dataContext)
    }
}
