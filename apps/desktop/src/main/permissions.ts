import type { Session } from 'electron'
import { isSiteURL, type SiteId } from '../shared/sites'

const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fullscreen'])

export function isPermissionAllowed(
  siteId: SiteId,
  permission: string,
  requestingUrl: string,
  isMainFrame: boolean,
): boolean {
  // Chromium only asks for an embedded page when the site embedding it allows full screen.
  if (!isMainFrame) {
    return permission === 'fullscreen'
  }

  if (!isSiteURL(siteId, requestingUrl)) {
    return false
  }

  return ALLOWED_PERMISSIONS.has(permission)
}

export function restrictPermissions(siteSession: Session, id: SiteId): void {
  siteSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(isPermissionAllowed(id, permission, details.requestingUrl, details.isMainFrame))
  })

  siteSession.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) =>
    isPermissionAllowed(
      id,
      permission,
      details.requestingUrl ?? requestingOrigin,
      details.isMainFrame,
    ),
  )
}
