export function getLocalItem(){
    return (key)=>{
        return localStorage.getItem(key)
    }
}
