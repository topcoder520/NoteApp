<template>
    <van-nav-bar title="日历" @click-right="clickRightEvent">
        <template #right>
            <span class="calendar-alarm-entry">
                <van-icon name="bell" size="16" />
                <span>闹钟</span>
            </span>
        </template>
    </van-nav-bar>
    <div ref="calendarRoot" class="calendar-wrap" @scroll.capture.passive="onCalendarScroll">
        <!-- Keep lazy rendering for smooth date selection. A small watchdog
             below re-triggers Vant's visibility calculation if a visible
             month is left with placeholder days after fast scrolling or
             returning to this kept-alive tab. -->
        <van-calendar :lazy-render="calendarLazyRender" :show-title="false" :show-subtitle="false" color="#8B9E8B" :min-date="minDate" :max-date="maxDate" :poppable="false"
            :show-confirm="false" :formatter="formatter" @select="SelectDate" @month-show="monthShow">
            <template v-slot:top-info="day">
                <van-icon v-show="day.topInfo > 0" class="tips" color="#C4927A" name="bookmark" />
            </template>
        </van-calendar>
    </div>
    <van-popup v-model:show="showPopup" @click-overlay="cancelPop" position="bottom"
        :style="{ height: '80%' }">
        <notes-view :Date="DateObj" :IsAll="true" :ShowNavBar="false" @openNotedetail="openNotedetail"></notes-view>
    </van-popup>
</template>
<script>
import { useWindowSize } from '@vant/use';
import { ref, onMounted, computed, reactive, onActivated, onDeactivated } from 'vue';
import { getServices } from '@/app/context.js';
import { calendar } from '@/plugin/calendar';
import { getPreMonths, getNextMonths } from '@/util/date';
import { useRouter } from 'vue-router';

import NotesView from '../notes/NotesView.vue';

export default {
    name: 'CalendarView',
    components: {
        NotesView,
    },
    setup() {

        const router = useRouter();

        const services = getServices();

        const vheight = ref('100%');
        const { height } = useWindowSize();
        const calendarRoot = ref(null);
        const calendarLazyRender = ref(true);
        let calendarCheckTimer = null;
        let calendarNudgeCount = 0;
        let calendarNudging = false;

        function calendarBody() {
            return calendarRoot.value?.querySelector('.van-calendar__body') || null;
        }

        function hasBlankVisibleMonth() {
            const body = calendarBody();
            if (!body) return false;
            const bounds = body.getBoundingClientRect();
            return Array.from(calendarRoot.value.querySelectorAll('.van-calendar__month'))
                .some((month) => {
                    const rect = month.getBoundingClientRect();
                    if (rect.bottom <= bounds.top + 1 || rect.top >= bounds.bottom - 1) {
                        return false;
                    }
                    if (month.querySelectorAll('.van-calendar__day').length === 0) return false;
                    // Vant renders lazy placeholders as plain .van-calendar__day
                    // cells without role="gridcell"; real date cells have it.
                    return month.querySelectorAll(
                        '.van-calendar__day[role="gridcell"]',
                    ).length === 0;
                });
        }

        function nudgeCalendarVisibility() {
            const body = calendarBody();
            if (!body || calendarNudging) return;
            calendarNudging = true;
            const top = body.scrollTop;
            const nudgedTop = top > 0 ? top - 1 : 1;
            body.scrollTop = nudgedTop;
            requestAnimationFrame(() => {
                if (Math.abs(body.scrollTop - nudgedTop) <= 2) body.scrollTop = top;
                calendarNudging = false;
            });
        }

        function scheduleCalendarVisibilityCheck(delay = 80) {
            if (calendarCheckTimer) clearTimeout(calendarCheckTimer);
            calendarCheckTimer = setTimeout(() => {
                calendarCheckTimer = null;
                checkCalendarVisibility();
            }, delay);
        }

        function checkCalendarVisibility() {
            if (!hasBlankVisibleMonth()) {
                calendarNudgeCount = 0;
                return;
            }
            if (calendarNudgeCount >= 2) {
                // Defensive fallback for an unexpected Vant visibility state:
                // showing every month is slower, but never leaves dates blank.
                calendarLazyRender.value = false;
                calendarNudgeCount = 0;
                return;
            }
            calendarNudgeCount += 1;
            nudgeCalendarVisibility();
            scheduleCalendarVisibilityCheck(120);
        }

        function onCalendarScroll() {
            scheduleCalendarVisibilityCheck();
        }

        //获取日历数据
        const caleListData = reactive({});
        const getCaleListData = async (Year, Month) => {
            const listData = await services.notes.listNotesNearMonths({ year: Year, month: Month });
            console.log('getNoteListNearMonth=>' + JSON.stringify(listData));
            var YearMonthData1 = [];
            var YearMonthData2 = [];
            var YearMonthData3 = [];
            const preData = getPreMonths(Year, Month);
            const nextData = getNextMonths(Year, Month);
            for (let index = 0; index < listData.length; index++) {
                const item = listData[index];
                if (item.year == Year && item.month == Month) {
                    YearMonthData1.push(item);
                } else if (item.year == preData.Year && item.month == preData.Month) {
                    YearMonthData2.push(item);
                } else if (item.year == nextData.Year && item.month == nextData.Month) {
                    YearMonthData3.push(item);
                }
            }
            caleListData[`${Year}-${Month}`] = YearMonthData1;
            caleListData[`${preData.Year}-${preData.Month}`] = YearMonthData2;
            caleListData[`${nextData.Year}-${nextData.Month}`] = YearMonthData3;
            //console.log('caleListData=>' + JSON.stringify(caleListData));
        };
        getCaleListData(new Date().getFullYear(), new Date().getMonth() + 1);
        onMounted(() => {
            vheight.value = height.value - 80 + 'px';
        })

        const formatter = computed(() => {
            return (day) => {
                const _time = new Date(day.date);
                const y = _time.getFullYear();
                const m = _time.getMonth() + 1;
                const d = _time.getDate();
                const w = _time.getDay();
                //   改变周六周日显示颜色
                if (w === 0 || w === 6) {
                    day.className = "weekendRed";
                }
                const info = calendar.solar2lunar(y, m, d);
                //console.log(info);

                const ntime = new Date();
                const ny = ntime.getFullYear();
                const nm = ntime.getMonth() + 1;
                const nd = ntime.getDate();

                if (y == ny && m == nm && d == nd) {
                    day.className += " today";
                }

                //   优先级:节日>节气>农历
                if (info.festival != null && info.festival != "") {
                    day.bottomInfo = info.festival;
                } else if (info.Term != null && info.Term != "") {
                    day.bottomInfo = info.Term;
                } else if (info.IDayCn != null && info.IDayCn != "") {
                    day.bottomInfo = info.IDayCn;
                }
                hasData(day, y, m, d);
                //console.log('测试Calendar');
                return day;
            };
        });

        //选择日期
        const showPopup = ref(false);
        const DateObj = reactive({ Year: 0, Month: 0, Day: 0 });
        const SelectDate = (value) => {
            const _time = new Date(value);
            const y = _time.getFullYear();
            const m = _time.getMonth() + 1;
            const d = _time.getDate();
            // const w = _time.getDay();
            console.log([y, m, d].join('-'));
            DateObj.Year = y;
            DateObj.Month = m;
            DateObj.Day = d;
            console.log(JSON.stringify(DateObj));
            showPopup.value = true;
            pushHistory();
        };

        //监听返回按钮---------START---------
        const pushHistory = () => {
            const state = { title: "title", url: "/Calendar" };
            window.history.pushState(state, state.title, state.url)
        };
        window.addEventListener('popstate', () => {
            console.log('popstate');
            if (isActived.value && showPopup.value) {
                showPopup.value = false;
            }
        }, false);
        //取消弹窗pop

        const cancelPop = () => {
            console.log('cancelPop');
            if (showPopup.value) {
                router.back();
            }
        }
        const isActived = ref(false);
        onActivated(() => {
            console.log("Cale actived");

            isActived.value = true;
            if (DateObj.Year == 0) {
                const date = new Date();
                DateObj.Year = date.getFullYear();
                DateObj.Month = date.getMonth() + 1;
                DateObj.Day = date.getDate();
            }
            getCaleListData(DateObj.Year, DateObj.Month);

            console.log('historyNote', historyNote.value.length);
            if (historyNote.value.length > 0) {
                console.log('showPop', showPopup.value);
                historyNote.value = [];
                setTimeout(() => {
                    showPopup.value = true;
                }, 100);
            }
            scheduleCalendarVisibilityCheck(160);
        });
        onDeactivated(() => {
            console.log("deactived");
            isActived.value = false;
            if (calendarCheckTimer) {
                clearTimeout(calendarCheckTimer);
                calendarCheckTimer = null;
            }
        });
        const historyNote = ref([]);
        const openNotedetail = (data) => {
            console.log('openNotedetail', JSON.stringify(data));
            historyNote.value.push(data.Id);
        };
        //-----------------END---------------

        const monthShow = (data) => {
            console.log('monthShow');
            console.log(JSON.stringify(data));
            getCaleListData(data.date.getFullYear(), data.date.getMonth() + 1);
        };


        const hasData = (day, y, m, d) => {
            var data = caleListData[`${y}-${m}`];
            //console.log('hasData=>' + y + ',' + m + ' = ' + JSON.stringify(data));
            if (data && data.length > 0) {
                for (let index = 0; index < data.length; index++) {
                    const item = data[index];
                    if (item.day == d) {
                        day.topInfo = 1;
                        break;
                    }
                }
            } else {
                day.topInfo = 0;
            }
        };

        const nowDate = new Date();

        //点击标题右侧按钮事件
        const clickRightEvent = ()=>{
            const query = {};
            if (DateObj.Year > 0) {
                const pad = (value) => String(value).padStart(2, '0');
                query.date = `${DateObj.Year}-${pad(DateObj.Month)}-${pad(DateObj.Day)}`;
            }
            router.push({ path: '/CalendarAlarm', query });
        }
        return {
            vheight,
            calendarRoot,
            calendarLazyRender,
            onCalendarScroll,
            minDate: new Date(nowDate.getFullYear() - 3, 0, 1),
            maxDate: new Date(nowDate.getFullYear() + 3, 11, 31),
            formatter,
            SelectDate,
            monthShow,
            showPopup,
            DateObj,
            cancelPop,
            openNotedetail,
            clickRightEvent,
        };
    }
}
</script>
<style lang="less">
.calendar-alarm-entry {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--accent-dark);
    font-size: 14px;
    font-weight: 500;
}

#app {
    background-color: var(--bg-card);

    .van-calendar {
        width: 100%;
        height: v-bind("vheight");

        .weekendRed {
            color: var(--danger);
        }

        .today {
            position: relative;
            color: var(--accent);
            font-weight: 700;

            &::after {
                content: '';
                position: absolute;
                bottom: 2px;
                left: 50%;
                transform: translateX(-50%);
                width: 6px;
                height: 6px;
                background-color: var(--accent);
                border-radius: 50%;
            }
        }

        .tips {
            position: absolute;
            top: 6px;
            right: 6px;
            width: 8px;
            height: 8px;
            background-color: var(--danger);
            border-radius: 50%;
        }
    }

    .van-calendar__day {
        transition: background-color 0.15s ease;
    }

    .van-calendar__day--selected {
        background-color: var(--accent);
        border-radius: var(--radius-input);
    }
}
</style>
