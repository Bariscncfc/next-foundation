// Localized defaults for the locale-agnostic shared components and layouts. Each builder accepts a
// translator from `useTranslations(namespace)` (Client Components and synchronous Server Components)
// or `await getTranslations(namespace)` (async Server Components) and returns props to spread:
//
//   const labels = dataTableLabels(useTranslations("data-table"));
//   <DataTablePagination table={table} labels={labels.pagination} />
//   <DataTableSearch {...labels.search} placeholder="Search projects…" />  // caller text wins
//
// Builders that return functions (data table) must run in the Client Component that renders the
// component: functions cannot cross the server-to-client boundary. Layout labels are strings only,
// so server layouts can pass them to client navigation. Templated labels keep a literal `{title}`
// or `{name}` placeholder that the component fills in.
import { useTranslations } from "next-intl";

type NavigationTranslator = ReturnType<typeof useTranslations<"navigation">>;
type CommonTranslator = ReturnType<typeof useTranslations<"common">>;
type AuthTranslator = ReturnType<typeof useTranslations<"auth">>;
type FormsTranslator = ReturnType<typeof useTranslations<"forms">>;
type DataTableTranslator = ReturnType<typeof useTranslations<"data-table">>;
type ErrorsTranslator = ReturnType<typeof useTranslations<"errors">>;

/** `labels` for `PublicLayout` and `DashboardLayout`. */
export function layoutLabels(t: NavigationTranslator) {
  return {
    navigation: t("main"),
    menu: t("menu"),
    openMenu: t("openMenu"),
    menuDescription: t("siteNavigation"),
    closeMenu: t("closeMenu"),
    toggleSidebar: t("toggleSidebar"),
    sidebarTitle: t("sidebarTitle"),
    sidebarDescription: t("sidebarDescription"),
    closeSidebar: t("closeMenu"),
    externalLink: t("opensInNewTab"),
    submenu: t("submenu", { title: "{title}" }),
    skipToContent: t("skipToContent"),
  };
}

/** Props for `UserMenu`. */
export function userMenuLabels(t: NavigationTranslator) {
  return { label: t("accountMenu"), signOutLabel: t("signOut") };
}

/** `labels` for `ThemeSwitcher`. */
export function themeSwitcherLabels(t: CommonTranslator) {
  return {
    trigger: t("theme.label"),
    title: t("theme.title"),
    light: t("theme.light"),
    dark: t("theme.dark"),
    system: t("theme.system"),
  };
}

/** `labels` for `AuthGuard`. */
export function authGuardLabels(t: AuthTranslator) {
  return {
    loading: t("checkingSession"),
    errorTitle: t("sessionUnavailable.title"),
    errorDescription: t("sessionUnavailable.description"),
    retry: t("sessionUnavailable.retry"),
  };
}

/** Props for `ForbiddenState`. */
export function forbiddenStateLabels(t: AuthTranslator) {
  return { title: t("forbidden.title"), description: t("forbidden.description") };
}

/** `labels` for `RouteError`, plus the text of its link to the home page. */
export function routeErrorLabels(t: ErrorsTranslator, tCommon: CommonTranslator) {
  return {
    title: t("generic.title"),
    description: t("page.description"),
    reference: t("generic.reference"),
    retry: tCommon("actions.retry"),
    backHome: t("page.backHome"),
    kinds: {
      network: { title: t("kinds.network.title"), description: t("kinds.network.description") },
      timeout: { title: t("kinds.timeout.title"), description: t("kinds.timeout.description") },
      unavailable: {
        title: t("kinds.unavailable.title"),
        description: t("kinds.unavailable.description"),
      },
      "rate-limited": {
        title: t("kinds.rateLimited.title"),
        description: t("kinds.rateLimited.description"),
      },
      unauthenticated: {
        title: t("kinds.unauthenticated.title"),
        description: t("kinds.unauthenticated.description"),
      },
      forbidden: {
        title: t("kinds.forbidden.title"),
        description: t("kinds.forbidden.description"),
      },
    },
  };
}

/** `routeErrorLabels` for the current locale, inside an `error.tsx` boundary. */
export function useRouteErrorLabels() {
  return routeErrorLabels(useTranslations("errors"), useTranslations("common"));
}

/** Props for the form components, grouped by component. */
export function formLabels(t: FormsTranslator) {
  return {
    actions: { submitLabel: t("actions.submit"), pendingLabel: t("actions.submitting") },
    errorSummary: { title: t("errorSummary") },
    select: {
      placeholder: t("select.placeholder"),
      loadingLabel: t("select.loading"),
      emptyLabel: t("select.empty"),
      clearLabel: t("select.clear"),
    },
    multiSelect: {
      placeholder: t("multiSelect.placeholder"),
      searchLabel: t("multiSelect.search"),
      loadingLabel: t("select.loading"),
      emptyLabel: t("select.empty"),
      clearLabel: t("select.clear"),
    },
    combobox: {
      placeholder: t("select.placeholder"),
      searchLabel: t("combobox.search"),
      searchPlaceholder: t("combobox.searchPlaceholder"),
      loadingLabel: t("select.loading"),
      emptyLabel: t("combobox.empty"),
      clearLabel: t("select.clear"),
    },
    datePicker: { placeholder: t("datePicker.placeholder"), clearLabel: t("datePicker.clear") },
    dateRangePicker: {
      placeholder: t("dateRangePicker.placeholder"),
      clearLabel: t("dateRangePicker.clear"),
    },
    fileUpload: {
      browseLabel: t("fileUpload.browse"),
      dropLabel: t("fileUpload.drop"),
      pendingLabel: t("fileUpload.uploading"),
      selectedFilesLabel: t("fileUpload.selectedFiles"),
      removeLabel: t("fileUpload.remove", { name: "{name}" }),
    },
    unsavedChanges: {
      title: t("unsavedChanges.title"),
      description: t("unsavedChanges.description"),
      confirmLabel: t("unsavedChanges.confirm"),
      cancelLabel: t("unsavedChanges.cancel"),
    },
  };
}

/** Props for the data table components, grouped by component. Client Components only. */
export function dataTableLabels(t: DataTableTranslator) {
  return {
    search: { label: t("search.label"), placeholder: t("search.placeholder") },
    toolbar: { resetLabel: t("resetFilters") },
    table: { emptyState: t("empty"), errorState: t("error"), loadingLabel: t("loadingRows") },
    skeleton: { label: t("loadingTable") },
    columnVisibility: { label: t("columns.label"), title: t("columns.title") },
    facetedFilter: { clearLabel: t("filters.clear") },
    dateRangeFilter: { clearLabel: t("filters.clearDates") },
    selection: {
      pageLabel: t("selection.selectPage"),
      clearLabel: t("selection.clear"),
      formatSummary: (count: number) => t("selection.summary", { count }),
    },
    /** Accessible name of a row checkbox (`rowLabel={(row) => selectRow(row.name)}`). */
    selectRow: (name: string) => t("selection.selectRow", { name }),
    /** Accessible name of a row's action menu. */
    rowActions: (name: string) => t("rowActions", { name }),
    pagination: {
      label: t("pagination.label"),
      noRows: t("pagination.noRows"),
      range: (from: number, to: number) => t("pagination.range", { from, to }),
      rangeOfTotal: (from: number, to: number, total: number) =>
        t("pagination.rangeOfTotal", { from, to, total }),
      rowsPerPage: t("pagination.rowsPerPage"),
      page: (page: number) => t("pagination.page", { page }),
      pageOfTotal: (page: number, pageCount: number) =>
        t("pagination.pageOfTotal", { page, pageCount }),
      first: t("pagination.first"),
      previous: t("pagination.previous"),
      next: t("pagination.next"),
      last: t("pagination.last"),
    },
  };
}

/** `dataTableLabels` for the current locale, inside a Client Component. */
export function useDataTableLabels() {
  return dataTableLabels(useTranslations("data-table"));
}

/** `formLabels` for the current locale. */
export function useFormLabels() {
  return formLabels(useTranslations("forms"));
}
