################################################################################
# TernOS management service
################################################################################

TERN_AGENT_VERSION = 0.1.0
TERN_AGENT_SITE = $(BR2_EXTERNAL_TERN_PATH)/package/tern-agent/src
TERN_AGENT_SITE_METHOD = local
TERN_AGENT_GOMOD = example.org/tern/agent
TERN_AGENT_BUILD_TARGETS = .
TERN_AGENT_INSTALL_TARGETS = .
TERN_AGENT_LICENSE = MIT
TERN_AGENT_LICENSE_FILES = LICENSE

$(eval $(golang-package))
