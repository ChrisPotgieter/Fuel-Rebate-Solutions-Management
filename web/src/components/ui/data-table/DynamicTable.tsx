import React from 'react';
import {
  Edit,
  Trash2,
  Download,
  Printer,
} from 'lucide-react';
import { Card } from '@/components/ui/primitives/card';
import FormButton from '@/components/ui/forms/FormButton';

export interface TableColumn<T = any> {
  key: string;
  header: string;
  width?: string;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  render?: (
    value: any,
    row: T,
    index: number
  ) => React.ReactNode;
  className?: string;
}

export interface TableAction<T = any> {
  type: 'view' | 'edit' | 'delete' | 'custom';
  icon?: React.ReactNode;
  label?: string;
  onClick: (row: T, index: number) => void;
  className?: string;
  title?: string;
  show?: (row: T) => boolean;
}

export interface ExportAction {
  type: 'print' | 'download' | 'custom';
  label: string;
  onClick: () => void;
  className?: string;
  icon?: React.ReactNode;
}

export interface DynamicTableProps<T = any> {
  data: T[];
  columns: TableColumn<T>[];
  keyField?: string;

  title?: string;
  subtitle?: string;

  loading?: boolean;
  emptyMessage?: string;

  className?: string;

  actions?: TableAction<T>[];
  exportActions?: ExportAction[];
  headerActions?: React.ReactNode;

  headerClassName?: string;

  rowClassName?:
    | string
    | ((row: T, index: number) => string);

  cellClassName?: string;

  responsive?: boolean;
  stickyHeader?: boolean;

  minTableWidth?: string;

  visibleRows?: number;
  rowHeight?: number;
}

const DynamicTable = <T extends Record<string, any>>({
  data,
  columns,
  keyField = 'id',

  title,
  subtitle,

  loading = false,
  emptyMessage = 'No data found',

  className = '',

  actions = [],
  exportActions = [],
  headerActions,

  headerClassName = 'bg-primary',

  rowClassName = 'hover:bg-gray-50',

  cellClassName =
    'px-3 py-3 whitespace-nowrap text-sm text-gray-900',

  responsive = true,
  stickyHeader = true,

  minTableWidth = '1200px',

  visibleRows = 10,
  rowHeight = 53,
}: DynamicTableProps<T>) => {
  /*
   * ---------------------------------------------------------
   * HELPERS
   * ---------------------------------------------------------
   */

  const getNestedValue = (
    obj: any,
    path: string
  ) => {
    return path
      .split('.')
      .reduce(
        (current, key) => current?.[key],
        obj
      );
  };

  const renderCell = (
    column: TableColumn<T>,
    row: T,
    index: number
  ) => {
    const value = getNestedValue(
      row,
      column.key
    );

    if (column.render) {
      return column.render(
        value,
        row,
        index
      );
    }

    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return (
        <span className="text-gray-400">
          -
        </span>
      );
    }

    return value;
  };

  /*
   * ---------------------------------------------------------
   * ACTIONS
   * ---------------------------------------------------------
   */

  const renderActions = (
    row: T,
    index: number
  ) => {
    if (!actions.length) {
      return null;
    }

    const visibleActions =
      actions.filter(
        action =>
          !action.show ||
          action.show(row)
      );

    return (
      <div className="flex items-center justify-end gap-2">
        {visibleActions.map(
          (action, actionIndex) => {
            let icon = action.icon;

            let defaultClassName =
              'text-gray-600 p-1 transition-colors';

            if (!icon) {
              switch (action.type) {
                case 'edit':
                  icon = <Edit size={18} />;
                  defaultClassName +=
                    ' hover:text-yellow-900';
                  break;

                case 'delete':
                  icon = <Trash2 size={18} />;
                  defaultClassName +=
                    ' hover:text-red-900';
                  break;

                default:
                  icon = action.label;
                  break;
              }
            }

            return (
              <button
                key={actionIndex}
                type="button"
                onClick={() =>
                  action.onClick(
                    row,
                    index
                  )
                }
                className={
                  action.className ||
                  defaultClassName
                }
                title={
                  action.title ||
                  action.label
                }
              >
                {icon}
              </button>
            );
          }
        )}
      </div>
    );
  };

  /*
   * ---------------------------------------------------------
   * TABLE CONFIGURATION
   * ---------------------------------------------------------
   */

  const totalColumns =
    columns.length +
    (actions.length > 0 ? 1 : 0);

  const maxTableHeight =
    visibleRows * rowHeight + 58;

  /*
   * ---------------------------------------------------------
   * COMPONENT
   * ---------------------------------------------------------
   */

  return (
    <Card
      className={`
        overflow-hidden
        ${className}
      `}
    >
      {/* =====================================================
          HEADER
      ===================================================== */}

      {(title ||
        subtitle ||
        exportActions.length > 0 ||
        headerActions) && (
        <div className="px-6 py-4 border-b border-gray-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">

            <div className="min-w-0">
              {title && (
                <h3 className="text-lg font-medium text-gray-900">
                  {title}
                </h3>
              )}

              {subtitle && (
                <p className="mt-1 text-sm text-gray-600">
                  {subtitle}
                </p>
              )}
            </div>

            {(exportActions.length > 0 ||
              headerActions) && (
              <div className="flex items-center gap-2 shrink-0">
                {exportActions.map(
                  (
                    exportAction,
                    index
                  ) => {
                    let icon =
                      exportAction.icon;

                    if (!icon) {
                      switch (
                        exportAction.type
                      ) {
                        case 'print':
                          icon = (
                            <Printer size={16} />
                          );
                          break;

                        case 'download':
                          icon = (
                            <Download
                              size={16}
                            />
                          );
                          break;
                      }
                    }

                    return (
                      <FormButton
                        key={index}
                        label={
                          exportAction.label
                        }
                        onClick={
                          exportAction.onClick
                        }
                        className={
                          exportAction.className ||
                          'bg-primary flex items-center gap-2'
                        }
                      />
                    );
                  }
                )}

                {headerActions}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================
          SINGLE SCROLL CONTAINER

          This is the ONLY element responsible for
          horizontal and vertical scrolling.
      ===================================================== */}

      <div
        className="w-full"
        style={{
          overflowX: responsive
            ? 'auto'
            : 'hidden',

          overflowY: 'auto',

          maxHeight: `${maxTableHeight}px`,

          WebkitOverflowScrolling:
            'touch',

          scrollbarGutter:
            'stable',
        }}
      >
        {/* ===================================================
            SINGLE TABLE

            Do NOT use table-layout: fixed.
            The table is allowed to grow naturally.
        =================================================== */}

        <table
          className="border-collapse"
          style={{
            tableLayout: 'auto',

            /*
             * The table is allowed to become wider than
             * the card when there are many columns.
             */
            minWidth: responsive
              ? minTableWidth
              : '100%',

            /*
             * Prevent the browser from squeezing all
             * columns into the available screen width.
             */
            width: 'max-content',
          }}
        >
          {/* =================================================
              COLUMN WIDTHS
          ================================================= */}

          <colgroup>
            {columns.map(
              (column, index) => (
                <col
                  key={index}
                  style={{
                    width:
                      column.width ||
                      'auto',
                  }}
                />
              )
            )}

            {actions.length > 0 && (
              <col
                style={{
                  width: '100px',
                }}
              />
            )}
          </colgroup>

          {/* =================================================
              HEADER
          ================================================= */}

          <thead
            className={`
              ${headerClassName}
              ${
                stickyHeader
                  ? 'sticky top-0 z-20'
                  : ''
              }
            `}
          >
            <tr>
              {columns.map(
                (
                  column,
                  index
                ) => (
                  <th
                    key={index}
                    scope="col"
                    className={`
                      px-3
                      py-4
                      text-xs
                      font-medium
                      text-white
                      uppercase
                      tracking-wider
                      align-middle
                      ${
                        column.className ||
                        ''
                      }
                    `}
                    style={{
                      width:
                        column.width ||
                        undefined,

                      minWidth:
                        column.width ||
                        '100px',

                      textAlign:
                        column.align ||
                        'left',

                      /*
                       * Header text can wrap.
                       * This prevents headers such as
                       * "REASON 2 DESCRIPTION" from
                       * overlapping another header.
                       */
                      whiteSpace: 'normal',

                      overflowWrap:
                        'break-word',

                      wordBreak:
                        'normal',
                    }}
                  >
                    {column.header}
                  </th>
                )
              )}

              {actions.length > 0 && (
                <th
                  scope="col"
                  className="
                    px-3
                    py-4
                    text-xs
                    font-medium
                    text-white
                    uppercase
                    tracking-wider
                    text-right
                    align-middle
                    whitespace-nowrap
                  "
                  style={{
                    minWidth: '100px',
                  }}
                >
                  Actions
                </th>
              )}
            </tr>
          </thead>

          {/* =================================================
              BODY
          ================================================= */}

          <tbody className="bg-white">

            {/* LOADING */}

            {loading && (
              <tr>
                <td
                  colSpan={totalColumns}
                  className="
                    px-6
                    py-8
                    text-center
                    text-gray-500
                  "
                >
                  <div className="flex items-center justify-center">

                    <div
                      className="
                        mr-3
                        h-6
                        w-6
                        animate-spin
                        rounded-full
                        border-b-2
                        border-primary
                      "
                    />

                    Loading...

                  </div>
                </td>
              </tr>
            )}

            {/* EMPTY */}

            {!loading &&
              data.length === 0 && (
                <tr>
                  <td
                    colSpan={totalColumns}
                    className="
                      px-6
                      py-8
                      text-center
                      text-gray-500
                    "
                  >
                    {emptyMessage}
                  </td>
                </tr>
              )}

            {/* DATA */}

            {!loading &&
              data.length > 0 &&
              data.map(
                (row, index) => {
                  const rowKey =
                    row[keyField] ??
                    index;

                  const rowClasses =
                    typeof rowClassName ===
                    'function'
                      ? rowClassName(
                          row,
                          index
                        )
                      : rowClassName;

                  return (
                    <tr
                      key={rowKey}
                      className={`
                        ${rowClasses}
                        border-b
                        border-gray-200
                      `}
                    >
                      {columns.map(
                        (
                          column,
                          columnIndex
                        ) => (
                          <td
                            key={
                              columnIndex
                            }
                            className={`
                              ${cellClassName}
                              align-middle
                              ${
                                column.className ||
                                ''
                              }
                            `}
                            style={{
                              width:
                                column.width ||
                                undefined,

                              minWidth:
                                column.width ||
                                '100px',

                              textAlign:
                                column.align ||
                                'left',

                              /*
                               * If a column has an
                               * explicit width, allow
                               * its content to wrap.
                               *
                               * This prevents long
                               * descriptions from running
                               * into the next column.
                               */
                              whiteSpace:
                                column.width
                                  ? 'normal'
                                  : 'nowrap',

                              overflowWrap:
                                'break-word',

                              wordBreak:
                                'normal',
                            }}
                          >
                            {renderCell(
                              column,
                              row,
                              index
                            )}
                          </td>
                        )
                      )}

                      {/* ACTIONS */}

                      {actions.length >
                        0 && (
                        <td
                          className={`
                            ${cellClassName}
                            text-right
                            align-middle
                            whitespace-nowrap
                          `}
                          style={{
                            minWidth:
                              '100px',
                          }}
                        >
                          {renderActions(
                            row,
                            index
                          )}
                        </td>
                      )}
                    </tr>
                  );
                }
              )}
          </tbody>
        </table>
      </div>

      {/* =====================================================
          FOOTER

          Outside the scroll container so it does not create
          a second horizontal scrollbar.
      ===================================================== */}

      {!loading &&
        data.length > 0 && (
          <div
            className="
              flex
              items-center
              justify-between
              gap-4
              border-t
              border-gray-100
              bg-gray-50
              px-6
              py-2
              text-xs
              text-gray-500
            "
          >
            <span>
              Showing{' '}
              <span className="font-medium text-gray-700">
                {data.length}
              </span>{' '}
              record
              {data.length !== 1
                ? 's'
                : ''}
            </span>

            {data.length >
              visibleRows && (
              <span className="text-primary whitespace-nowrap">
                ↕ Scroll to see all{' '}
                {data.length} rows
              </span>
            )}
          </div>
        )}
    </Card>
  );
};

export default DynamicTable;