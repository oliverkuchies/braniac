package dev.braniac.intellij

import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.notification.Notifications
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.StartupActivity

class BraniacStartupActivity : StartupActivity.DumbAware {
    override fun runActivity(project: Project) {
        val service = BraniacService.getInstance(project)
        if (!service.shouldOfferOnboarding()) {
            return
        }
        val notification = NotificationGroupManager.getInstance()
            .getNotificationGroup("Braniac")
            .createNotification(
                "Pick the topics you want to learn",
                "Braniac shapes every tour and answer around what you want to learn.",
                NotificationType.INFORMATION,
            )
            .addAction(NotificationAction.createSimpleExpiring("Choose topics") { service.editProfile() })
        Notifications.Bus.notify(notification, project)
    }
}
