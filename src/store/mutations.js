export function setRefreshListState(state,isRefresh){
    state.RefreshListState = isRefresh;
}

//本地存储
export function setLocalItem(state,keyval){
    localStorage.setItem(keyval.key,keyval.val);
}
export function removeLocalItem(state,key){
    localStorage.removeItem(key);
}
