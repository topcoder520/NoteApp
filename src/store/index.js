import { createStore } from 'vuex'
import state from './state';
import * as mutations from './mutations';
import * as actions from './actions';

export default createStore({
  state: state,
  mutations: mutations,
  actions: actions,
  modules: {
  }
})
