let appContext = null;

export function setAppContext(context) {
  appContext = context;
}

export function getAppContext() {
  if (!appContext) {
    throw new Error('应用数据层尚未初始化');
  }
  return appContext;
}

export function getServices() {
  return getAppContext().services;
}

export function getRepositories() {
  return getAppContext().repositories;
}

export function getPlatform() {
  return getAppContext().platform;
}
